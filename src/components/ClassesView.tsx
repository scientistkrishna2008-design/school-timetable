import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { getTeachingSlots } from '../../shared/solver.js';
import type { SchoolClass, SchoolConfig, SubjectAssignment } from '../../shared/types.js';

interface ClassesViewProps {
  config: SchoolConfig;
  onChange: (next: SchoolConfig) => void;
}

export function ClassesView({ config, onChange }: ClassesViewProps) {
  const [activeClassId, setActiveClassId] = useState(config.classes[0]?.id ?? '');
  const [newClassName, setNewClassName] = useState('');
  const [newClassStream, setNewClassStream] = useState('');

  const teachingSlotsCount = getTeachingSlots(config.schedule).length;
  const weeklyCapacity = config.activeDays.length * teachingSlotsCount;

  const activeClass = config.classes.find((c) => c.id === activeClassId) ?? config.classes[0];

  const updateClass = (updated: SchoolClass) => {
    onChange({
      ...config,
      classes: config.classes.map((c) => (c.id === updated.id ? updated : c)),
    });
  };

  const updateAssignment = (assignmentId: string, patch: Partial<SubjectAssignment>) => {
    if (!activeClass) return;
    updateClass({
      ...activeClass,
      assignments: activeClass.assignments.map((a) =>
        a.id === assignmentId ? { ...a, ...patch } : a
      ),
    });
  };

  const addAssignment = () => {
    if (!activeClass) return;
    const next: SubjectAssignment = {
      id: `${activeClass.id}-subj-${Date.now()}`,
      subjectName: 'New Subject',
      subjectCode: 'SUB',
      teacherId: config.teachers[0]?.id ?? '',
      periodsPerWeek: 2,
      consecutivePeriods: 1,
      preferMorning: false,
    };
    updateClass({
      ...activeClass,
      assignments: [...activeClass.assignments, next],
    });
  };

  const removeAssignment = (assignmentId: string) => {
    if (!activeClass) return;
    updateClass({
      ...activeClass,
      assignments: activeClass.assignments.filter((a) => a.id !== assignmentId),
    });
  };

  const addClass = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newClassName.trim();
    if (!name) return;
    const id = name.replace(/\s+/g, '-');
    const created: SchoolClass = {
      id,
      name,
      stream: newClassStream.trim() || 'General',
      room: 'Room New',
      classTeacherId: config.teachers[0]?.id,
      assignments: [],
    };
    onChange({
      ...config,
      classes: [...config.classes, created],
    });
    setActiveClassId(id);
    setNewClassName('');
    setNewClassStream('');
  };

  const removeClass = (classId: string) => {
    if (config.classes.length <= 1) return;
    const remaining = config.classes.filter((c) => c.id !== classId);
    onChange({
      ...config,
      classes: remaining,
    });
    if (activeClassId === classId) {
      setActiveClassId(remaining[0]?.id ?? '');
    }
  };

  const assignedTotal = activeClass
    ? activeClass.assignments.reduce((sum, a) => sum + a.periodsPerWeek, 0) +
      config.fixedSlots.filter((f) => f.classId === activeClass.id).length
    : 0;

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Classes, Default Subjects & Weekly Quotas</h2>
            <p className="card-desc">
              Pre-configured for Higher Secondary (11th & 12th). Customize subjects, assigned teachers,
              and weekly period counts.
            </p>
          </div>
          <form onSubmit={addClass} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ width: 110 }}
              placeholder="e.g. 11-D"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
            />
            <input
              className="input"
              style={{ width: 140 }}
              placeholder="Stream (e.g. Arts)"
              value={newClassStream}
              onChange={(e) => setNewClassStream(e.target.value)}
            />
            <button className="btn" type="submit">
              <Plus size={14} /> Add Class
            </button>
          </form>
        </div>

        <div className="pill-list" style={{ marginBottom: 18 }}>
          {config.classes.map((cls) => {
            const total = cls.assignments.reduce((s, a) => s + a.periodsPerWeek, 0);
            return (
              <button
                key={cls.id}
                className={`pill-btn ${activeClass?.id === cls.id ? 'active' : ''}`}
                onClick={() => setActiveClassId(cls.id)}
              >
                {cls.name} ({total}/{weeklyCapacity})
              </button>
            );
          })}
        </div>

        {activeClass && (
          <div>
            <div className="grid-4" style={{ marginBottom: 16 }}>
              <div className="field">
                <label className="field-label">Class Name</label>
                <input
                  className="input"
                  value={activeClass.name}
                  onChange={(e) => updateClass({ ...activeClass, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="field-label">Stream / Section</label>
                <input
                  className="input"
                  value={activeClass.stream}
                  onChange={(e) => updateClass({ ...activeClass, stream: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="field-label">Room</label>
                <input
                  className="input"
                  value={activeClass.room}
                  onChange={(e) => updateClass({ ...activeClass, room: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="field-label">Class Teacher</label>
                <select
                  className="select"
                  value={activeClass.classTeacherId ?? ''}
                  onChange={(e) =>
                    updateClass({ ...activeClass, classTeacherId: e.target.value || undefined })
                  }
                >
                  <option value="">— None —</option>
                  {config.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="notice" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                Weekly Periods Assigned: <strong>{assignedTotal}</strong> / {weeklyCapacity} available slots
                {assignedTotal > weeklyCapacity && ' (Exceeds weekly slots — reduce some periods)'}
              </span>
              {config.classes.length > 1 && (
                <button
                  className="btn btn-sm"
                  type="button"
                  onClick={() => removeClass(activeClass.id)}
                >
                  <Trash2 size={13} /> Delete Class
                </button>
              )}
            </div>

            <div className="table-wrap">
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Subject Name</th>
                    <th style={{ width: 90 }}>Code</th>
                    <th>Assigned Teacher</th>
                    <th style={{ width: 105 }}>Periods / Week</th>
                    <th style={{ width: 120 }}>Block Type</th>
                    <th style={{ width: 90 }}>Morning</th>
                    <th style={{ width: 65 }}>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {activeClass.assignments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <input
                          className="input"
                          value={a.subjectName}
                          onChange={(e) => updateAssignment(a.id, { subjectName: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input mono"
                          value={a.subjectCode}
                          onChange={(e) => updateAssignment(a.id, { subjectCode: e.target.value })}
                        />
                      </td>
                      <td>
                        <select
                          className="select"
                          value={a.teacherId}
                          onChange={(e) => updateAssignment(a.id, { teacherId: e.target.value })}
                        >
                          {config.teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.department})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          max={20}
                          value={a.periodsPerWeek}
                          onChange={(e) =>
                            updateAssignment(a.id, {
                              periodsPerWeek: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </td>
                      <td>
                        <select
                          className="select"
                          value={a.consecutivePeriods}
                          onChange={(e) =>
                            updateAssignment(a.id, {
                              consecutivePeriods: Number(e.target.value) === 2 ? 2 : 1,
                            })
                          }
                        >
                          <option value={1}>Single (1P)</option>
                          <option value={2}>Double Lab (2P)</option>
                        </select>
                      </td>
                      <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(a.preferMorning)}
                          onChange={(e) =>
                            updateAssignment(a.id, { preferMorning: e.target.checked })
                          }
                        />
                      </td>
                      <td>
                        <button
                          className="btn btn-sm"
                          type="button"
                          onClick={() => removeAssignment(a.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button className="btn" type="button" onClick={addAssignment} style={{ marginTop: 12 }}>
              <Plus size={14} /> Add Subject to {activeClass.name}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
