import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, LogOut, RefreshCw } from 'lucide-react';
import { createDefaultSchoolConfig } from '../shared/defaultSchoolData.js';
import { generateTimetable } from '../shared/solver.js';
import type {
  AuthUser,
  GeneratedTimetable,
  SchoolConfig,
  SheetsSyncStatus,
} from '../shared/types.js';
import { AbsenteesView } from './components/AbsenteesView.js';
import { ClassesView } from './components/ClassesView.js';
import { LoginView } from './components/LoginView.js';
import { SettingsView } from './components/SettingsView.js';
import { TeachersView } from './components/TeachersView.js';
import { TimetableView } from './components/TimetableView.js';
import { exportAllClassesPdf } from './utils/pdfExport.js';

type TabKey = 'timetable' | 'absentees' | 'classes' | 'teachers' | 'settings';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('timetable');
  const [config, setConfig] = useState<SchoolConfig>(() => createDefaultSchoolConfig());
  const [timetable, setTimetable] = useState<GeneratedTimetable | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [sheetsStatus, setSheetsStatus] = useState<SheetsSyncStatus | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as { authenticated: boolean; user: AuthUser | null };
        return data.authenticated ? data.user : null;
      })
      .then((authedUser) => {
        if (active) {
          setUser(authedUser);
          setCheckingAuth(false);
        }
      })
      .catch(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch('/api/state')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load state');
        return (await res.json()) as {
          config: SchoolConfig;
          lastTimetable: GeneratedTimetable | null;
          sheetsStatus?: SheetsSyncStatus;
        };
      })
      .then((data) => {
        if (!active) return;
        setConfig(data.config);
        setTimetable(data.lastTimetable ?? generateTimetable(data.config));
        if (data.sheetsStatus) setSheetsStatus(data.sheetsStatus);
      })
      .catch(() => {
        // Fallback to default config
      });
    return () => {
      active = false;
    };
  }, [user]);

  const persistState = useCallback(
    (nextConfig: SchoolConfig, nextTimetable: GeneratedTimetable | null) => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      setSaveState('saving');
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: nextConfig, lastTimetable: nextTimetable }),
          });
          if (!res.ok) {
            setSaveState('error');
            return;
          }
          const data = (await res.json()) as { sheetsStatus?: SheetsSyncStatus };
          if (data.sheetsStatus) setSheetsStatus(data.sheetsStatus);
          setSaveState(data.sheetsStatus?.lastError ? 'error' : 'saved');
        } catch {
          setSaveState('error');
        }
      }, 350);
    },
    []
  );

  const handleConfigChange = (nextConfig: SchoolConfig) => {
    setConfig(nextConfig);
    persistState(nextConfig, timetable);
  };

  const handleGenerate = () => {
    const nextTt = generateTimetable(config);
    setTimetable(nextTt);
    setActiveTab('timetable');
    persistState(config, nextTt);
  };

  const handleSyncFromSheet = async () => {
    setSyncMessage('Reloading from Google Sheet...');
    try {
      const res = await fetch('/api/state/sync-from-sheet', { method: 'POST' });
      const data = (await res.json()) as {
        config?: SchoolConfig;
        sheetsStatus?: SheetsSyncStatus;
        error?: string;
      };
      if (data.sheetsStatus) setSheetsStatus(data.sheetsStatus);
      if (!res.ok || !data.config) {
        setSyncMessage(data.error || 'Sync failed.');
        return;
      }
      setConfig(data.config);
      setTimetable(generateTimetable(data.config));
      setSyncMessage('Synced latest data from Google Sheet.');
    } catch {
      setSyncMessage('Network error while syncing from Google Sheet.');
    }
  };

  const handlePushToSheet = async () => {
    setSyncMessage('Pushing current data to Google Sheet...');
    try {
      const res = await fetch('/api/state/push-to-sheet', { method: 'POST' });
      const data = (await res.json()) as {
        sheetsStatus?: SheetsSyncStatus;
        error?: string;
      };
      if (data.sheetsStatus) setSheetsStatus(data.sheetsStatus);
      setSyncMessage(
        res.ok ? 'All data pushed to Google Sheet.' : data.error || 'Push failed.'
      );
    } catch {
      setSyncMessage('Network error while pushing to Google Sheet.');
    }
  };

  const handleLinkSpreadsheet = async (spreadsheetId: string) => {
    setSyncMessage('Connecting Google Sheet...');
    try {
      const res = await fetch('/api/sheets/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spreadsheetId }),
      });
      const data = (await res.json()) as {
        status?: SheetsSyncStatus;
        synced?: boolean;
        seededEmptySheet?: boolean;
        state?: { config: SchoolConfig };
        error?: string;
      };
      if (data.status) setSheetsStatus(data.status);
      if (!res.ok) {
        setSyncMessage(data.error || 'Failed to link Google Sheet.');
        return;
      }
      if (data.state?.config) {
        setConfig(data.state.config);
        setTimetable(generateTimetable(data.state.config));
      }
      setSyncMessage(
        data.seededEmptySheet
          ? 'Connected empty Google Sheet and populated it with school defaults.'
          : data.synced
            ? 'Connected and loaded data from Google Sheet.'
            : 'Spreadsheet ID saved. Add Service Account credentials in .env to enable live sync.'
      );
    } catch {
      setSyncMessage('Network error while linking Google Sheet.');
    }
  };

  const handleResetDefaults = async () => {
    try {
      const res = await fetch('/api/state/reset', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as {
          config: SchoolConfig;
          sheetsStatus?: SheetsSyncStatus;
        };
        const freshTt = generateTimetable(data.config);
        setConfig(data.config);
        setTimetable(freshTt);
        if (data.sheetsStatus) setSheetsStatus(data.sheetsStatus);
        persistState(data.config, freshTt);
        return;
      }
    } catch {
      // ignore and reset locally
    }
    const defaults = createDefaultSchoolConfig();
    const freshTt = generateTimetable(defaults);
    setConfig(defaults);
    setTimetable(freshTt);
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  };

  if (checkingAuth) {
    return (
      <div className="login-shell">
        <p className="muted">Checking coordinator session...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginView onAuthenticated={setUser} />;
  }

  const storageSummary = sheetsStatus?.active
    ? sheetsStatus.lastError
      ? `Google Sheet error: ${sheetsStatus.lastError}`
      : 'Synced with Google Sheet'
    : 'Local JSON storage';

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div>
            <h1 className="brand-title">{config.schoolName}</h1>
            <p className="brand-sub">
              {config.academicYear} &middot;{' '}
              {saveState === 'saving'
                ? 'Saving changes...'
                : saveState === 'error'
                  ? 'Save error'
                  : 'All changes saved'}{' '}
              &middot; {storageSummary}
            </p>
          </div>

          <div className="topbar-actions">
            {sheetsStatus?.active && (
              <button className="btn btn-sm" onClick={handleSyncFromSheet}>
                <RefreshCw size={13} />
                Reload Sheet
              </button>
            )}
            <button className="btn btn-primary" onClick={handleGenerate}>
              <RefreshCw size={14} />
              Generate Timetable
            </button>
            <button
              className="btn"
              disabled={!timetable}
              onClick={() => timetable && exportAllClassesPdf(timetable, config)}
            >
              <Download size={14} />
              All Classes PDF
            </button>
            <div className="user-pill">
              <span>{user.email}</span>
              {user.mode === 'dev-preview' && <span className="mono">[DEV]</span>}
            </div>
            <button className="btn btn-sm" onClick={handleLogout} title="Sign out">
              <LogOut size={13} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <nav className="nav-bar">
        <div className="nav-inner">
          <button
            className={`nav-tab ${activeTab === 'timetable' ? 'active' : ''}`}
            onClick={() => setActiveTab('timetable')}
          >
            1. Timetable & PDF
          </button>
          <button
            className={`nav-tab ${activeTab === 'absentees' ? 'active' : ''}`}
            onClick={() => setActiveTab('absentees')}
          >
            2. Absentees ({config.absentees.length})
          </button>
          <button
            className={`nav-tab ${activeTab === 'classes' ? 'active' : ''}`}
            onClick={() => setActiveTab('classes')}
          >
            3. Classes & Subjects ({config.classes.length})
          </button>
          <button
            className={`nav-tab ${activeTab === 'teachers' ? 'active' : ''}`}
            onClick={() => setActiveTab('teachers')}
          >
            4. Teachers ({config.teachers.length})
          </button>
          <button
            className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            5. Timings, Constraints & Sheet Sync
          </button>
        </div>
      </nav>

      <main className="main-content">
        {activeTab === 'timetable' && (
          <TimetableView config={config} timetable={timetable} onGenerate={handleGenerate} />
        )}
        {activeTab === 'absentees' && (
          <AbsenteesView
            config={config}
            onChange={handleConfigChange}
            onGenerate={handleGenerate}
          />
        )}
        {activeTab === 'classes' && (
          <ClassesView config={config} onChange={handleConfigChange} />
        )}
        {activeTab === 'teachers' && (
          <TeachersView config={config} onChange={handleConfigChange} />
        )}
        {activeTab === 'settings' && (
          <SettingsView
            config={config}
            onChange={handleConfigChange}
            onResetDefaults={handleResetDefaults}
            sheetsStatus={sheetsStatus}
            syncMessage={syncMessage}
            onLinkSpreadsheet={handleLinkSpreadsheet}
            onSyncFromSheet={handleSyncFromSheet}
            onPushToSheet={handlePushToSheet}
          />
        )}
      </main>
    </div>
  );
}

export default App;
