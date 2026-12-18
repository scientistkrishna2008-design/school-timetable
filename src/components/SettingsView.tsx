import { useEffect, useState } from 'react';
import { ExternalLink, Plus, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import { getTeachingSlots } from '../../shared/solver.js';
import type {
  DayOfWeek,
  FixedSlotRule,
  SchoolConfig,
  SheetsSyncStatus,
  TimeSlot,
} from '../../shared/types.js';

interface SettingsViewProps {
  config: SchoolConfig;
  onChange: (next: SchoolConfig) => void;
  onResetDefaults: () => void;
  sheetsStatus: SheetsSyncStatus | null;
  syncMessage: string | null;
  onLinkSpreadsheet: (spreadsheetId: string) => void;
  onSyncFromSheet: () => void;
  onPushToSheet: () => void;
}

const ALL_DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function SettingsView({
  config,
  onChange,
  onResetDefaults,
  sheetsStatus,
  syncMessage,
  onLinkSpreadsheet,
  onSyncFromSheet,
  onPushToSheet,
}: SettingsViewProps) {
  const [fixedClassId, setFixedClassId] = useState(config.classes[0]?.id ?? '');
  const [fixedDay, setFixedDay] = useState<DayOfWeek>('Friday');
  const [fixedPeriod, setFixedPeriod] = useState(8);
  const [fixedLabel, setFixedLabel] = useState('Assembly / Mentoring');
  const [fixedTeacherId, setFixedTeacherId] = useState('');
  const [sheetInput, setSheetInput] = useState(sheetsStatus?.spreadsheetId ?? '');

  useEffect(() => {
    if (sheetsStatus?.spreadsheetId) {
      setSheetInput(sheetsStatus.spreadsheetId);
    }
  }, [sheetsStatus?.spreadsheetId]);

  const teachingSlots = getTeachingSlots(config.schedule);

  const toggleDay = (day: DayOfWeek) => {
    const exists = config.activeDays.includes(day);
    if (exists && config.activeDays.length <= 1) return;
    const nextDays = ALL_DAYS.filter((d) =>
      d === day ? !exists : config.activeDays.includes(d)
    );
    onChange({ ...config, activeDays: nextDays });
  };

  const renumberSchedule = (slots: TimeSlot[]): TimeSlot[] => {
    let p = 1;
    return slots.map((s) =>
      s.isBreak ? { ...s, periodNumber: undefined } : { ...s, periodNumber: p++ }
    );
  };

  const updateSlot = (id: string, patch: Partial<TimeSlot>) => {
    const next = config.schedule.map((s) => (s.id === id ? { ...s, ...patch } : s));
    onChange({ ...config, schedule: renumberSchedule(next) });
  };

  const addSlot = (isBreak: boolean) => {
    const next: TimeSlot = {
      id: `slot-${Date.now()}`,
      label: isBreak ? 'Break' : `Period ${teachingSlots.length + 1}`,
      startTime: '15:30',
      endTime: '16:15',
      isBreak,
    };
    onChange({ ...config, schedule: renumberSchedule([...config.schedule, next]) });
  };

  const removeSlot = (id: string) => {
    onChange({
      ...config,
      schedule: renumberSchedule(config.schedule.filter((s) => s.id !== id)),
    });
  };

  const addFixedSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixedClassId || !fixedLabel.trim()) return;
    const rule: FixedSlotRule = {
      id: `fix-${Date.now()}`,
      classId: fixedClassId,
      day: fixedDay,
      periodNumber: fixedPeriod,
      label: fixedLabel.trim(),
      teacherId: fixedTeacherId || undefined,
    };
    onChange({
      ...config,
      fixedSlots: [...config.fixedSlots, rule],
    });
  };

  return (
    <div>
      <div className="card card-strong">
        <div className="card-header">
          <div>
            <h2 className="card-title">Google Spreadsheet Storage Sync</h2>
            <p className="card-desc">
              Store and update Teachers, Classes, Subjects, Timings, and Absentees directly in a Google Sheet.
            </p>
          </div>
          {sheetsStatus?.spreadsheetUrl && (
            <a
              className="btn btn-sm"
              href={sheetsStatus.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={13} /> Open Sheet
            </a>
          )}
        </div>

        <div className="notice" style={{ marginBottom: 14 }}>
          <div>
            <strong>Credentials Status:</strong>{' '}
            {sheetsStatus?.hasCredentials
              ? `Service Account ready (${sheetsStatus.serviceAccountEmail}). Share your Google Sheet as Editor with this email.`
              : 'Service Account not configured yet. Add GOOGLE_SERVICE_ACCOUNT_KEY_FILE (or EMAIL + PRIVATE_KEY) to .env.'}
          </div>
          <div>
            <strong>Sync Mode:</strong>{' '}
            {sheetsStatus?.active
              ? 'Active — UI edits automatically sync to Google Sheets.'
              : 'Local JSON fallback (server/data/school-state.json).'}
          </div>
          {sheetsStatus?.lastError && (
            <div style={{ marginTop: 4 }}>
              <strong>Last Sync Error:</strong> {sheetsStatus.lastError}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field" style={{ flex: 1, minWidth: 260 }}>
            <label className="field-label">Google Spreadsheet URL or ID</label>
            <input
              className="input mono"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/.../edit or Spreadsheet ID"
            />
          </div>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => onLinkSpreadsheet(sheetInput)}
          >
            Connect Sheet
          </button>
          <button
            className="btn"
            type="button"
            disabled={!sheetsStatus?.active}
            onClick={onSyncFromSheet}
          >
            <RefreshCw size={13} /> Reload from Sheet
          </button>
          <button
            className="btn"
            type="button"
            disabled={!sheetsStatus?.active}
            onClick={onPushToSheet}
          >
            <Upload size={13} /> Push to Sheet
          </button>
        </div>

        {syncMessage && (
          <div className="notice" style={{ marginTop: 12, marginBottom: 0 }}>
            {syncMessage}
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">School Identity & Working Days</h2>
              <p className="card-desc">Appears at the top of every generated PDF page.</p>
            </div>
            <button className="btn btn-sm" type="button" onClick={onResetDefaults}>
              <RotateCcw size={13} /> Reset Defaults
            </button>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label className="field-label">School Name</label>
            <input
              className="input"
              value={config.schoolName}
              onChange={(e) => onChange({ ...config, schoolName: e.target.value })}
            />
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label className="field-label">Academic Year / Wing</label>
            <input
              className="input"
              value={config.academicYear}
              onChange={(e) => onChange({ ...config, academicYear: e.target.value })}
            />
          </div>
          <div className="field">
            <label className="field-label">Active Teaching Days</label>
            <div className="pill-list">
              {ALL_DAYS.map((day) => (
                <button
                  type="button"
                  key={day}
                  className={`pill-btn ${config.activeDays.includes(day) ? 'active' : ''}`}
                  onClick={() => toggleDay(day)}
                >
                  {day}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 4 }}>
            Timetable Logic & Constraints
          </h2>
          <p className="card-desc" style={{ marginBottom: 14 }}>
            Rules applied automatically during timetable generation.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.constraints.avoidSameSubjectTwicePerDay}
                onChange={(e) =>
                  onChange({
                    ...config,
                    constraints: {
                      ...config.constraints,
                      avoidSameSubjectTwicePerDay: e.target.checked,
                    },
                  })
                }
              />
              Avoid scheduling the same subject twice on the same day (when weekly periods ≤ days)
            </label>

            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.constraints.preferMorningForLabsOrCore}
                onChange={(e) =>
                  onChange({
                    ...config,
                    constraints: {
                      ...config.constraints,
                      preferMorningForLabsOrCore: e.target.checked,
                    },
                  })
                }
              />
              Prefer morning periods for core subjects and double-period labs
            </label>

            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.constraints.autoSubstituteAbsentees}
                onChange={(e) =>
                  onChange({
                    ...config,
                    constraints: {
                      ...config.constraints,
                      autoSubstituteAbsentees: e.target.checked,
                    },
                  })
                }
              />
              Automatically assign free teachers as substitutes when a teacher is absent
            </label>

            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.constraints.allowDoublePeriodAcrossBreak}
                onChange={(e) =>
                  onChange({
                    ...config,
                    constraints: {
                      ...config.constraints,
                      allowDoublePeriodAcrossBreak: e.target.checked,
                    },
                  })
                }
              />
              Allow 2-period lab blocks to span across a break
            </label>

            <div className="field" style={{ maxWidth: 260, marginTop: 4 }}>
              <label className="field-label">Max Consecutive Periods per Teacher</label>
              <input
                className="input"
                type="number"
                min={1}
                max={8}
                value={config.constraints.maxConsecutiveSameTeacher}
                onChange={(e) =>
                  onChange({
                    ...config,
                    constraints: {
                      ...config.constraints,
                      maxConsecutiveSameTeacher: Math.max(1, Number(e.target.value) || 3),
                    },
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Default Class Hours & Break Timings</h2>
            <p className="card-desc">
              Configure the daily bell schedule. Teaching periods are numbered automatically.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm" type="button" onClick={() => addSlot(false)}>
              <Plus size={13} /> Add Period
            </button>
            <button className="btn btn-sm" type="button" onClick={() => addSlot(true)}>
              <Plus size={13} /> Add Break
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="grid-table">
            <thead>
              <tr>
                <th>Label</th>
                <th style={{ width: 120 }}>Type</th>
                <th style={{ width: 120 }}>Start Time</th>
                <th style={{ width: 120 }}>End Time</th>
                <th style={{ width: 70 }}>Delete</th>
              </tr>
            </thead>
            <tbody>
              {config.schedule.map((slot) => (
                <tr key={slot.id}>
                  <td>
                    <input
                      className="input"
                      value={slot.label}
                      onChange={(e) => updateSlot(slot.id, { label: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="select"
                      value={slot.isBreak ? 'break' : 'class'}
                      onChange={(e) => updateSlot(slot.id, { isBreak: e.target.value === 'break' })}
                    >
                      <option value="class">Class Period</option>
                      <option value="break">Break</option>
                    </select>
                  </td>
                  <td>
                    <input
                      className="input mono"
                      value={slot.startTime}
                      onChange={(e) => updateSlot(slot.id, { startTime: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="input mono"
                      value={slot.endTime}
                      onChange={(e) => updateSlot(slot.id, { endTime: e.target.value })}
                    />
                  </td>
                  <td>
                    <button
                      className="btn btn-sm"
                      type="button"
                      onClick={() => removeSlot(slot.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 4 }}>
          Fixed / Pinned Slots (Optional)
        </h2>
        <p className="card-desc" style={{ marginBottom: 12 }}>
          Lock specific activities like Assembly, Mentoring, or Club Hour to a fixed day & period.
        </p>

        <form onSubmit={addFixedSlot} className="grid-4" style={{ alignItems: 'end', marginBottom: 14 }}>
          <div className="field">
            <label className="field-label">Class</label>
            <select
              className="select"
              value={fixedClassId}
              onChange={(e) => setFixedClassId(e.target.value)}
            >
              {config.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label">Day & Period</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                className="select"
                value={fixedDay}
                onChange={(e) => setFixedDay(e.target.value as DayOfWeek)}
              >
                {config.activeDays.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={fixedPeriod}
                onChange={(e) => setFixedPeriod(Number(e.target.value))}
              >
                {teachingSlots.map((s) => (
                  <option key={s.id} value={s.periodNumber}>
                    P{s.periodNumber}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label className="field-label">Activity Label</label>
            <input
              className="input"
              value={fixedLabel}
              onChange={(e) => setFixedLabel(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
            <div className="field" style={{ flex: 1 }}>
              <label className="field-label">Teacher (Opt.)</label>
              <select
                className="select"
                value={fixedTeacherId}
                onChange={(e) => setFixedTeacherId(e.target.value)}
              >
                <option value="">None</option>
                {config.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn" type="submit">
              <Plus size={14} /> Pin
            </button>
          </div>
        </form>

        {config.fixedSlots.length > 0 && (
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Day</th>
                  <th>Period</th>
                  <th>Label</th>
                  <th>Teacher</th>
                  <th>Remove</th>
                </tr>
              </thead>
              <tbody>
                {config.fixedSlots.map((f) => (
                  <tr key={f.id}>
                    <td>{f.classId}</td>
                    <td>{f.day}</td>
                    <td>Period {f.periodNumber}</td>
                    <td>{f.label}</td>
                    <td>{config.teachers.find((t) => t.id === f.teacherId)?.name ?? '—'}</td>
                    <td>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          onChange({
                            ...config,
                            fixedSlots: config.fixedSlots.filter((x) => x.id !== f.id),
                          })
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
