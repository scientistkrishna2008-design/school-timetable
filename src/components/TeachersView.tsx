import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { SchoolConfig, Teacher } from '../../shared/types.js';

interface TeachersViewProps {
  config: SchoolConfig;
  onChange: (next: SchoolConfig) => void;
}

export function TeachersView({ config, onChange }: TeachersViewProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [department, setDepartment] = useState('');
  const [maxPerDay, setMaxPerDay] = useState(5);

  const getWeeklyLoad = (teacherId: string): number => {
    let total = 0;
    for (const cls of config.classes) {
      for (const a of cls.assignments) {
        if (a.teacherId === teacherId) total += a.periodsPerWeek;
      }
    }
    return total;
  };

  const addTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const next: Teacher = {
      id: `t-${Date.now()}`,
      name: name.trim(),
      code: (code.trim() || name.trim().slice(0, 2)).toUpperCase(),
      department: department.trim() || 'General',
      maxPeriodsPerDay: Math.max(1, maxPerDay),
      unavailableSlots: [],
    };
    onChange({ ...config, teachers: [...config.teachers, next] });
    setName('');
    setCode('');
    setDepartment('');
  };

  const updateTeacher = (id: string, patch: Partial<Teacher>) => {
    onChange({
      ...config,
      teachers: config.teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const removeTeacher = (id: string) => {
    onChange({
      ...config,
      teachers: config.teachers.filter((t) => t.id !== id),
      absentees: config.absentees.filter((a) => a.teacherId !== id),
    });
  };

  return (
    <div>
      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 12 }}>
          Add Teacher
        </h2>
        <form onSubmit={addTeacher} className="grid-4" style={{ alignItems: 'end' }}>
          <div className="field">
            <label className="field-label">Full Name</label>
            <input
              className="input"
              placeholder="e.g. Mr. Karthik Rao"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="field-label">Short Code</label>
            <input
              className="input mono"
              placeholder="e.g. KR2"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label">Department</label>
            <input
              className="input"
              placeholder="e.g. Physics"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
            <div className="field" style={{ width: 95 }}>
              <label className="field-label">Max / Day</label>
              <input
                className="input"
                type="number"
                min={1}
                max={8}
                value={maxPerDay}
                onChange={(e) => setMaxPerDay(Number(e.target.value) || 5)}
              />
            </div>
            <button className="btn btn-primary" type="submit">
              <Plus size={14} /> Add
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Faculty Roster ({config.teachers.length})</h2>
            <p className="card-desc">
              Edit daily limits or mark blocked slots (format: <code className="mono">Monday:1, Friday:8</code>).
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="grid-table">
            <thead>
              <tr>
                <th>Name</th>
                <th style={{ width: 80 }}>Code</th>
                <th>Department</th>
                <th style={{ width: 95 }}>Max / Day</th>
                <th style={{ width: 105 }}>Weekly Load</th>
                <th>Unavailable Slots (e.g. Monday:1)</th>
                <th style={{ width: 65 }}>Delete</th>
              </tr>
            </thead>
            <tbody>
              {config.teachers.map((t) => {
                const load = getWeeklyLoad(t.id);
                return (
                  <tr key={t.id}>
                    <td>
                      <input
                        className="input"
                        value={t.name}
                        onChange={(e) => updateTeacher(t.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input mono"
                        value={t.code}
                        onChange={(e) => updateTeacher(t.id, { code: e.target.value.toUpperCase() })}
                      />
                    </td>
                    <td>
                      <input
                        className="input"
                        value={t.department}
                        onChange={(e) => updateTeacher(t.id, { department: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={10}
                        value={t.maxPeriodsPerDay}
                        onChange={(e) =>
                          updateTeacher(t.id, {
                            maxPeriodsPerDay: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                      />
                    </td>
                    <td className="mono" style={{ verticalAlign: 'middle' }}>
                      {load} / {t.maxPeriodsPerDay * config.activeDays.length}
                    </td>
                    <td>
                      <input
                        className="input mono"
                        placeholder="None"
                        value={t.unavailableSlots.join(', ')}
                        onChange={(e) =>
                          updateTeacher(t.id, {
                            unavailableSlots: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </td>
                    <td>
                      <button
                        className="btn btn-sm"
                        type="button"
                        onClick={() => removeTeacher(t.id)}
                        disabled={load > 0}
                        title={
                          load > 0
                            ? 'Reassign this teacher’s subjects before deleting'
                            : 'Delete teacher'
                        }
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
      </div>
    </div>
  );
}
