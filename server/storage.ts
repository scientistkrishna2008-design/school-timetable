import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GeneratedTimetable, SchoolConfig } from '../shared/types.js';
import { createDefaultSchoolConfig } from '../shared/defaultSchoolData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parentDir = path.resolve(__dirname, '..');
const ROOT_DIR =
  path.basename(parentDir) === 'dist-server' ? path.resolve(parentDir, '..') : parentDir;
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'school-timetable-data')
  : path.join(ROOT_DIR, 'server', 'data');
const DATA_FILE = path.join(DATA_DIR, 'school-state.json');

export interface PersistedState {
  config: SchoolConfig;
  lastTimetable: GeneratedTimetable | null;
  updatedAt: string;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadSchoolState(): PersistedState {
  ensureDataDir();
  if (!fs.existsSync(DATA_FILE)) {
    const initial: PersistedState = {
      config: createDefaultSchoolConfig(),
      lastTimetable: null,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }

  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed.config || !Array.isArray(parsed.config.classes)) {
      throw new Error('Invalid state file');
    }
    return parsed;
  } catch {
    const fallback: PersistedState = {
      config: createDefaultSchoolConfig(),
      lastTimetable: null,
      updatedAt: new Date().toISOString(),
    };
    return fallback;
  }
}

export function saveSchoolState(state: PersistedState): PersistedState {
  ensureDataDir();
  const next: PersistedState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}
