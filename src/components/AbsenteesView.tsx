import { useRef, useState } from 'react';
import { Trash2, Upload, UserMinus } from 'lucide-react';
import type { AbsenteeRecord, DayOfWeek, SchoolConfig } from '../../shared/types.js';

interface AbsenteesViewProps {
  config: SchoolConfig;
  onChange: (next: SchoolConfig) => void;
  onGenerate: () => void;
}

const ALL_DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function AbsenteesView({ config, onChange, onGenerate }: AbsenteesViewProps) {
  const [teacherId, setTeacherId] = useState(config.teachers[0]?.id ?? '');
  const [allWeek, setAllWeek] = useState(true);
  const [selectedDays, setSelectedDays] = useState<DayOfWeek[]>(['Monday']);
  const [substituteTeacherId, setSubstituteTeacherId] = useState('');
  const [reason, setReason] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleDay = (day: DayOfWeek) => {
    setSelectedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const addAbsentee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherId) return;
    if (!allWeek && selectedDays.length === 0) return;

    const record: AbsenteeRecord = {
      id: `abs-${Date.now()}`,
      teacherId,
      days: allWeek ? 'ALL' : selectedDays,
      substituteTeacherId: substituteTeacherId || undefined,
      reason: reason.trim() || undefined,
    };

    onChange({
      ...config,
      absentees: [...config.absentees.filter((a) => a.teacherId !== teacherId), record],
    });
    setReason('');
    setSubstituteTeacherId('');
  };

  const removeAbsentee = (id: string) => {
    onChange({
      ...config,
      absentees: config.absentees.filter((a) => a.id !== id),
    });
  };

  const parseAndImportLines = (text: string) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.toLowerCase().startsWith('teacher'));

    const imported: AbsenteeRecord[] = [];
    const unmatched: string[] = [];

    for (const line of lines) {
      const parts = line.split(',').map((p) => p.trim());
      const query = (parts[0] || '').toLowerCase();
      if (!query) continue;

      const matchedTeacher = config.teachers.find(
        (t) =>
          t.code.toLowerCase() === query ||
          t.name.toLowerCase() === query ||
          t.name.toLowerCase().includes(query)
      );

      if (!matchedTeacher) {
        unmatched.push(parts[0]);
        continue;
      }

      const daysToken = (parts[1] || 'ALL').trim();
      let days: DayOfWeek[] | 'ALL' = 'ALL';
      if (daysToken.toUpperCase() !== 'ALL') {
        const parsedDays = daysToken
          .split(/[;|/]/)
          .map((d) => d.trim().toLowerCase())
          .map((d) => ALL_DAYS.find((ad) => ad.toLowerCase().startsWith(d.slice(0, 3))))
          .filter((d): d is DayOfWeek => Boolean(d));
        if (parsedDays.length > 0) {
          days = parsedDays;
        }
      }

      imported.push({
        id: `abs-${Date.now()}-${matchedTeacher.id}`,
        teacherId: matchedTeacher.id,
        days,
        reason: parts[2] || 'Uploaded via absentee list',
      });
    }

    if (imported.length > 0) {
      const importedIds = new Set(imported.map((i) => i.teacherId));
      onChange({
        ...config,
        absentees: [...config.absentees.filter((a) => !importedIds.has(a.teacherId)), ...imported],
      });
    }

    setUploadStatus(
      `Imported ${imported.length} absentee(s).${
        unmatched.length > 0 ? ` Could not match: ${unmatched.join(', ')}` : ''
      }`
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      parseAndImportLines(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const downloadSampleCsv = () => {
    const sample = [
      'Teacher Name or Code,Days (ALL or Mon;Tue),Reason',
      'RV,Monday;Tuesday,Official duty',
      'Mrs. Anita Nair,ALL,Leave',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-absentees.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="grid-2">
        <div className="card">
          <h2 className="card-title">Mark Absent Teacher</h2>
          <p className="card-desc" style={{ marginBottom: 14 }}>
            The generator reschedules classes onto present days or assigns a free substitute teacher.
          </p>

          <form onSubmit={addAbsentee}>
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">Teacher</label>
              <select
                className="select"
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
              >
                {config.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code}) — {t.department}
                  </option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 12 }}>
              <label className="field-label">Absence Duration</label>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={allWeek}
                    onChange={() => setAllWeek(true)}
                  />
                  Entire Week
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={!allWeek}
                    onChange={() => setAllWeek(false)}
                  />
                  Specific Day(s)
                </label>
              </div>
              {!allWeek && (
                <div className="pill-list">
                  {config.activeDays.map((d) => (
                    <button
                      type="button"
                      key={d}
                      className={`pill-btn ${selectedDays.includes(d) ? 'active' : ''}`}
                      onClick={() => toggleDay(d)}
                    >
                      {d.slice(0, 3)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div className="field">
                <label className="field-label">Preferred Substitute (Optional)</label>
                <select
                  className="select"
                  value={substituteTeacherId}
                  onChange={(e) => setSubstituteTeacherId(e.target.value)}
                >
                  <option value="">Auto-assign free teacher</option>
                  {config.teachers
                    .filter((t) => t.id !== teacherId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.department})
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label">Reason (Optional)</label>
                <input
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Medical leave"
                />
              </div>
            </div>

            <button className="btn btn-primary" type="submit">
              <UserMinus size={14} />
              Add Absentee
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Upload Absentee List (CSV / Text)</h2>
              <p className="card-desc">
                Format: <code className="mono">Teacher Name or Code, Days, Reason</code>
              </p>
            </div>
            <button className="btn btn-sm" type="button" onClick={downloadSampleCsv}>
              Sample CSV
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />
          <button
            className="btn"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{ marginBottom: 12 }}
          >
            <Upload size={14} />
            Upload CSV / TXT File
          </button>

          <div className="field" style={{ marginBottom: 10 }}>
            <label className="field-label">Or Paste Absentee Lines</label>
            <textarea
              className="textarea mono"
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'RV, Monday;Tuesday, Exam duty\nMrs. Anita Nair, ALL, Leave'}
            />
          </div>
          <button
            className="btn"
            type="button"
            disabled={!bulkText.trim()}
            onClick={() => {
              parseAndImportLines(bulkText);
              setBulkText('');
            }}
          >
            Import Pasted Lines
          </button>

          {uploadStatus && (
            <div className="notice" style={{ marginTop: 12, marginBottom: 0 }}>
              {uploadStatus}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Current Absentees ({config.absentees.length})</h2>
            <p className="card-desc">
              Click "Apply & Regenerate Timetable" after updating absentees.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {config.absentees.length > 0 && (
              <button
                className="btn"
                onClick={() => onChange({ ...config, absentees: [] })}
              >
                Clear All
              </button>
            )}
            <button className="btn btn-primary" onClick={onGenerate}>
              Apply & Regenerate Timetable
            </button>
          </div>
        </div>

        {config.absentees.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No teachers are currently marked absent. All teachers are available for their regular
            assignments.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Department</th>
                  <th>Absent Days</th>
                  <th>Manual Substitute</th>
                  <th>Reason</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {config.absentees.map((abs) => {
                  const t = config.teachers.find((x) => x.id === abs.teacherId);
                  const sub = abs.substituteTeacherId
                    ? config.teachers.find((x) => x.id === abs.substituteTeacherId)
                    : null;
                  return (
                    <tr key={abs.id}>
                      <td style={{ fontWeight: 600 }}>{t?.name ?? abs.teacherId}</td>
                      <td>{t?.department ?? '—'}</td>
                      <td>{abs.days === 'ALL' ? 'Entire Week' : abs.days.join(', ')}</td>
                      <td>{sub ? sub.name : 'Auto-assign'}</td>
                      <td>{abs.reason || '—'}</td>
                      <td>
                        <button
                          className="btn btn-sm"
                          onClick={() => removeAbsentee(abs.id)}
                          title="Remove absentee"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
