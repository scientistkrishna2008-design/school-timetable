import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { ALLOWED_GOOGLE_ACCOUNTS, isAllowedGoogleAccount } from '../config/allowedAccounts.js';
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
const ROOT_DIR =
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

const PORT = Number(process.env.PORT || 3001);
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(`school-timetable-dev-${ROOT_DIR}`).digest('hex');
const COOKIE_NAME = 'school_tt_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const oauthClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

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
    if (!isAllowedGoogleAccount(parsed.email)) return null;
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
    res.status(401).json({ error: 'Unauthorized. Please sign in with an authorized Google account.' });
    return;
  }
  req.user = {
    email: session.email,
    name: session.name,
    picture: session.picture,
    mode: session.mode,
  };
  next();
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.get('/api/auth/config', (_req, res) => {
  const devPreviewEnabled = !GOOGLE_CLIENT_ID && process.env.NODE_ENV !== 'production';
  res.json({
    googleClientId: GOOGLE_CLIENT_ID,
    devPreviewEnabled,
    allowedAccountsCount: ALLOWED_GOOGLE_ACCOUNTS.length,
  });
});

app.get('/api/auth/me', (req, res) => {
  const session = verifySession(req.cookies?.[COOKIE_NAME] as string | undefined);
  if (!session) {
    res.status(401).json({ authenticated: false, user: null });
    return;
  }
  res.json({
    authenticated: true,
    user: {
      email: session.email,
      name: session.name,
      picture: session.picture,
      mode: session.mode,
    },
  });
});

app.post('/api/auth/google', async (req, res) => {
  const { credential } = req.body as { credential?: string };
  if (!oauthClient || !GOOGLE_CLIENT_ID) {
    res.status(400).json({ error: 'GOOGLE_CLIENT_ID is not configured on the server.' });
    return;
  }
  if (!credential) {
    res.status(400).json({ error: 'Missing Google credential token.' });
    return;
  }

  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      res.status(403).json({ error: 'Google account email could not be verified.' });
      return;
    }

    if (!isAllowedGoogleAccount(payload.email)) {
      res.status(403).json({
        error: `Access denied for ${payload.email}. Only coordinator accounts verified in config/allowedAccounts.ts may access this portal.`,
      });
      return;
    }

    const user: AuthUser = {
      email: payload.email.toLowerCase(),
      name: payload.name || payload.email,
      picture: payload.picture,
      mode: 'google',
    };

    const sessionToken = signSession({ ...user, exp: Date.now() + SESSION_TTL_MS });
    res.cookie(COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SESSION_TTL_MS,
      path: '/',
    });

    res.json({ authenticated: true, user });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google token verification failed.';
    res.status(401).json({ error: message });
  }
});

app.post('/api/auth/dev-login', (req, res) => {
  if (GOOGLE_CLIENT_ID || process.env.NODE_ENV === 'production') {
    res.status(403).json({
      error: 'Development preview sign-in is disabled when GOOGLE_CLIENT_ID is set or in production.',
    });
    return;
  }

  const { email, name } = req.body as { email?: string; name?: string };
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Enter a valid Google email address to test.' });
    return;
  }

  if (!isAllowedGoogleAccount(email)) {
    res.status(403).json({
      error: `Access denied for ${email.trim().toLowerCase()}. This account is not in config/allowedAccounts.ts.`,
    });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user: AuthUser = {
    email: normalizedEmail,
    name: (name && name.trim()) || normalizedEmail.split('@')[0],
    mode: 'dev-preview',
  };

  const sessionToken = signSession({ ...user, exp: Date.now() + SESSION_TTL_MS });
  res.cookie(COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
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

// Serve built client in production
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`School Timetable server listening on http://localhost:${PORT}`);
  if (!GOOGLE_CLIENT_ID) {
    console.log('Note: GOOGLE_CLIENT_ID not set; Dev Preview sign-in is enabled against config/allowedAccounts.ts.');
  }
});
