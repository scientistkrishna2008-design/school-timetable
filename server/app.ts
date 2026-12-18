import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  findAllowedAccountById,
  verifyCoordinatorCredentials,
} from '../config/allowedAccounts.js';
import { createDefaultSchoolConfig } from '../shared/defaultSchoolData.js';
import type { AuthUser, GeneratedTimetable, SchoolConfig } from '../shared/types.js';
import {
  getSheetsStatus,
  readFromGoogleSheet,
  saveSpreadsheetId,
  setSheetsLastError,
  writeToGoogleSheet,
} from './sheetsStorage.js';
import { loadSchoolState, saveSchoolState } from './storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parentDir = path.resolve(__dirname, '..');
export const ROOT_DIR =
  path.basename(parentDir) === 'dist-server' ? path.resolve(parentDir, '..') : parentDir;

function loadEnvFiles(): void {
  for (const fileName of ['.env', '.env.local']) {
    const fullPath = path.join(ROOT_DIR, fileName);
    if (!fs.existsSync(fullPath)) continue;
    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

loadEnvFiles();

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(`school-timetable-dev-${ROOT_DIR}`).digest('hex');
const COOKIE_NAME = 'school_tt_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

interface SessionPayload extends AuthUser {
  exp: number;
}

function signSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (Date.now() > parsed.exp) return null;
    if (!findAllowedAccountById(parsed.id)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function requireCoordinator(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  const session = verifySession(token);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    return;
  }
  req.user = {
    id: session.id,
    name: session.name,
  };
  next();
}

export const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.get('/api/auth/me', (req, res) => {
  const session = verifySession(req.cookies?.[COOKIE_NAME] as string | undefined);
  if (!session) {
    res.status(401).json({ authenticated: false, user: null });
    return;
  }
  res.json({
    authenticated: true,
    user: {
      id: session.id,
      name: session.name,
    },
  });
});

app.post('/api/auth/login', (req, res) => {
  const { id, password } = req.body as { id?: string; password?: string };
  if (!id || !password) {
    res.status(400).json({ error: 'Please enter both ID and password.' });
    return;
  }

  const account = verifyCoordinatorCredentials(id, password);
  if (!account) {
    res.status(401).json({ error: 'Invalid ID or password.' });
    return;
  }

  const user: AuthUser = {
    id: account.id,
    name: account.name,
  };

  const sessionToken = signSession({ ...user, exp: Date.now() + SESSION_TTL_MS });
  res.cookie(COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PRODUCTION,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });

  res.json({ authenticated: true, user });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/state', requireCoordinator, async (_req, res) => {
  const localState = loadSchoolState();
  const sheetsStatus = getSheetsStatus();

  if (sheetsStatus.active) {
    try {
      const { config } = await readFromGoogleSheet(localState.config);
      const synced = saveSchoolState({
        config,
        lastTimetable: localState.lastTimetable,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ...synced, sheetsStatus: getSheetsStatus() });
      return;
    } catch (err) {
      setSheetsLastError(err);
    }
  }

  res.json({ ...localState, sheetsStatus: getSheetsStatus() });
});

app.put('/api/state', requireCoordinator, async (req, res) => {
  const { config, lastTimetable } = req.body as {
    config?: SchoolConfig;
    lastTimetable?: GeneratedTimetable | null;
  };
  if (!config || !Array.isArray(config.classes) || !Array.isArray(config.teachers)) {
    res.status(400).json({ error: 'Invalid school configuration payload.' });
    return;
  }

  const saved = saveSchoolState({
    config,
    lastTimetable: lastTimetable ?? null,
    updatedAt: new Date().toISOString(),
  });

  if (getSheetsStatus().active) {
    try {
      await writeToGoogleSheet(saved.config, saved.lastTimetable);
    } catch (err) {
      setSheetsLastError(err);
    }
  }

  res.json({ ...saved, sheetsStatus: getSheetsStatus() });
});

app.post('/api/state/reset', requireCoordinator, async (_req, res) => {
  const reset = saveSchoolState({
    config: createDefaultSchoolConfig(),
    lastTimetable: null,
    updatedAt: new Date().toISOString(),
  });

  if (getSheetsStatus().active) {
    try {
      await writeToGoogleSheet(reset.config, null);
    } catch (err) {
      setSheetsLastError(err);
    }
  }

  res.json({ ...reset, sheetsStatus: getSheetsStatus() });
});

app.get('/api/sheets/status', requireCoordinator, (_req, res) => {
  res.json(getSheetsStatus());
});

app.post('/api/sheets/link', requireCoordinator, async (req, res) => {
  const { spreadsheetId } = req.body as { spreadsheetId?: string };
  saveSpreadsheetId(spreadsheetId ?? '');
  const status = getSheetsStatus();
  if (!status.active) {
    res.json({ status, synced: false });
    return;
  }

  try {
    const localState = loadSchoolState();
    const { config, seededEmptySheet } = await readFromGoogleSheet(localState.config);
    const saved = saveSchoolState({
      config,
      lastTimetable: localState.lastTimetable,
      updatedAt: new Date().toISOString(),
    });
    res.json({
      status: getSheetsStatus(),
      synced: true,
      seededEmptySheet,
      state: saved,
    });
  } catch (err) {
    setSheetsLastError(err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to connect to Google Sheet.',
      status: getSheetsStatus(),
    });
  }
});

app.post('/api/state/sync-from-sheet', requireCoordinator, async (_req, res) => {
  const status = getSheetsStatus();
  if (!status.active) {
    res.status(400).json({ error: 'Google Sheets sync is not configured yet.' });
    return;
  }
  try {
    const localState = loadSchoolState();
    const { config, seededEmptySheet } = await readFromGoogleSheet(localState.config);
    const saved = saveSchoolState({
      config,
      lastTimetable: localState.lastTimetable,
      updatedAt: new Date().toISOString(),
    });
    res.json({ ...saved, seededEmptySheet, sheetsStatus: getSheetsStatus() });
  } catch (err) {
    setSheetsLastError(err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to read from Google Sheet.',
      sheetsStatus: getSheetsStatus(),
    });
  }
});

app.post('/api/state/push-to-sheet', requireCoordinator, async (_req, res) => {
  const status = getSheetsStatus();
  if (!status.active) {
    res.status(400).json({ error: 'Google Sheets sync is not configured yet.' });
    return;
  }
  try {
    const localState = loadSchoolState();
    await writeToGoogleSheet(localState.config, localState.lastTimetable);
    res.json({ ok: true, sheetsStatus: getSheetsStatus() });
  } catch (err) {
    setSheetsLastError(err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to write to Google Sheet.',
      sheetsStatus: getSheetsStatus(),
    });
  }
});
