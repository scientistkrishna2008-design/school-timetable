import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JWT } from 'google-auth-library';
import {
  SHEET_TABS,
  configToSheetRanges,
  extractSpreadsheetId,
  sheetRangesToConfig,
} from '../shared/sheetsMapper.js';
import type { GeneratedTimetable, SchoolConfig } from '../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parentDir = path.resolve(__dirname, '..');
const ROOT_DIR =
  path.basename(parentDir) === 'dist-server' ? path.resolve(parentDir, '..') : parentDir;
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'school-timetable-data')
  : path.join(ROOT_DIR, 'server', 'data');
const SHEETS_SETTINGS_FILE = path.join(DATA_DIR, 'sheets-config.json');

interface SheetsLinkSettings {
  spreadsheetId: string;
}

export interface SheetsStatus {
  hasCredentials: boolean;
  serviceAccountEmail: string | null;
  spreadsheetId: string;
  spreadsheetUrl: string | null;
  active: boolean;
  lastError: string | null;
}

let lastSheetsError: string | null = null;
let cachedJwtClient: JWT | null = null;
let cachedCredKey: string | null = null;

function readSavedSpreadsheetId(): string {
  const envId = (process.env.GOOGLE_SPREADSHEET_ID || '').trim();
  if (envId) return extractSpreadsheetId(envId);

  try {
    if (fs.existsSync(SHEETS_SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SHEETS_SETTINGS_FILE, 'utf8')) as SheetsLinkSettings;
      if (parsed.spreadsheetId) return extractSpreadsheetId(parsed.spreadsheetId);
    }
  } catch {
    // ignore corrupt settings file
  }
  return '';
}

export function saveSpreadsheetId(rawInput: string): string {
  const id = extractSpreadsheetId(rawInput);
  const dir = path.dirname(SHEETS_SETTINGS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(SHEETS_SETTINGS_FILE, JSON.stringify({ spreadsheetId: id }, null, 2), 'utf8');
  lastSheetsError = null;
  return id;
}

function loadServiceAccountCredentials(): { email: string; privateKey: string } | null {
  const keyFile = (process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE || 'service-account.json').trim();
  if (keyFile) {
    const resolved = path.isAbsolute(keyFile) ? keyFile : path.join(ROOT_DIR, keyFile);
    if (fs.existsSync(resolved)) {
      try {
        const json = JSON.parse(fs.readFileSync(resolved, 'utf8')) as {
          client_email?: string;
          private_key?: string;
        };
        if (json.client_email && json.private_key) {
          return { email: json.client_email, privateKey: json.private_key };
        }
      } catch {
        // fall through
      }
    }
  }

  const email = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
  const rawKey = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').trim();
  if (email && rawKey) {
    return {
      email,
      privateKey: rawKey.replace(/\\n/g, '\n'),
    };
  }
  return null;
}

async function getAccessToken(): Promise<string> {
  const creds = loadServiceAccountCredentials();
  if (!creds) {
    throw new Error(
      'Google Sheets Service Account credentials are not configured in .env.'
    );
  }
  const cacheKey = `${creds.email}:${creds.privateKey.slice(0, 32)}`;
  if (!cachedJwtClient || cachedCredKey !== cacheKey) {
    cachedJwtClient = new JWT({
      email: creds.email,
      key: creds.privateKey,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    cachedCredKey = cacheKey;
  }
  const { token } = await cachedJwtClient.getAccessToken();
  if (!token) throw new Error('Unable to acquire Google Sheets access token.');
  return token;
}

export function getSheetsStatus(): SheetsStatus {
  const creds = loadServiceAccountCredentials();
  const spreadsheetId = readSavedSpreadsheetId();
  return {
    hasCredentials: Boolean(creds),
    serviceAccountEmail: creds?.email ?? null,
    spreadsheetId,
    spreadsheetUrl: spreadsheetId
      ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
      : null,
    active: Boolean(creds && spreadsheetId),
    lastError: lastSheetsError,
  };
}

async function sheetsFetch(url: string, init: RequestInit, token: string): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const bodyText = await res.text();
    let msg = `Google Sheets API error (${res.status})`;
    try {
      const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
      if (parsed.error?.message) msg = parsed.error.message;
    } catch {
      if (bodyText) msg = bodyText.slice(0, 200);
    }
    throw new Error(msg);
  }
  return res;
}

async function ensureTabsExist(spreadsheetId: string, token: string): Promise<void> {
  const metaRes = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    { method: 'GET' },
    token
  );
  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter((t): t is string => Boolean(t))
  );

  const missingTabs = SHEET_TABS.filter((tab) => !existingTitles.has(tab));
  if (missingTabs.length === 0) return;

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    },
    token
  );
}

export async function readFromGoogleSheet(
  fallbackConfig: SchoolConfig
): Promise<{ config: SchoolConfig; seededEmptySheet: boolean }> {
  const status = getSheetsStatus();
  if (!status.active) {
    throw new Error('Google Sheets sync is not active.');
  }
  const token = await getAccessToken();
  await ensureTabsExist(status.spreadsheetId, token);

  const readTabs = ['Settings', 'Timings', 'Teachers', 'Classes', 'Subjects', 'Absentees', 'Fixed_Slots'];
  const params = readTabs.map((t) => `ranges=${encodeURIComponent(`${t}!A1:Z1000`)}`).join('&');
  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(status.spreadsheetId)}/values:batchGet?${params}`,
    { method: 'GET' },
    token
  );
  const data = (await res.json()) as {
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  };

  const rangesByTab: Record<string, string[][]> = {};
  for (const vr of data.valueRanges ?? []) {
    const tabName = (vr.range ?? '').split('!')[0].replace(/^'|'$/g, '');
    if (tabName) rangesByTab[tabName] = vr.values ?? [];
  }

  const parsed = sheetRangesToConfig(rangesByTab);
  lastSheetsError = null;

  if (parsed.isEmptySheet) {
    await writeToGoogleSheet(fallbackConfig, null);
    return { config: fallbackConfig, seededEmptySheet: true };
  }

  return { config: parsed.config, seededEmptySheet: false };
}

export async function writeToGoogleSheet(
  config: SchoolConfig,
  lastTimetable: GeneratedTimetable | null
): Promise<void> {
  const status = getSheetsStatus();
  if (!status.active) return;

  const token = await getAccessToken();
  await ensureTabsExist(status.spreadsheetId, token);

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(status.spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: SHEET_TABS.map((t) => `${t}!A1:Z2000`),
      }),
    },
    token
  );

  const data = configToSheetRanges(config, lastTimetable);
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(status.spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    },
    token
  );

  lastSheetsError = null;
}

export function setSheetsLastError(err: unknown): void {
  lastSheetsError = err instanceof Error ? err.message : String(err);
}
