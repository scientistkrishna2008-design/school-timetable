import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { GeneratedTimetable, SchoolConfig } from '../../shared/types.js';
import { exportAllClassesPdf } from '../utils/pdfExport.js';

interface TimetableViewProps {
  config: SchoolConfig;
  timetable: GeneratedTimetable | null;
  onGenerate: () => void;
}

export function TimetableView({ config, timetable, onGenerate }: TimetableViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');

  if (!timetable) {
    return (
      <div className="card card-strong">
        <div className="card-header">
          <div>
            <h2 className="card-title">Ready to Generate Weekly Timetable</h2>
            <p className="card-desc">
              Default Higher Secondary (Classes 11 & 12) timings, subjects, and teachers are pre-loaded.
              Mark any absent teachers or adjust constraints, then generate the timetable.
            </p>
          </div>
          <button className="btn btn-primary" onClick={onGenerate}>
            <RefreshCw size={14} />
            Generate Timetable
          </button>
        </div>
      </div>
    );
  }

  const visibleTimetables =
    selectedClassId === 'ALL'
      ? timetable.classTimetables
      : timetable.classTimetables.filter((c) => c.classId === selectedClassId);

  return (
    <div>
      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="stat-box">
          <div className="stat-label">Periods Scheduled</div>
          <div className="stat-value">
            {timetable.stats.totalSlotsScheduled} / {timetable.stats.totalSlotsRequired}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Unplaced Conflicts</div>
          <div className="stat-value">{timetable.stats.conflictsCount}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Substitutions</div>
          <div className="stat-value">{timetable.stats.substitutionsCount}</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Uncovered Slots</div>
          <div className="stat-value">{timetable.stats.uncoveredCount}</div>
        </div>
      </div>

      {timetable.warnings.length > 0 && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 8 }}>
            Solver Notes & Constraints Check
          </h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
            {timetable.warnings.map((w, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>
                <strong style={{ textTransform: 'uppercase' }}>[{w.severity}]</strong> {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Generated Class Timetables</h2>
            <p className="card-desc">
              Generated {new Date(timetable.generatedAt).toLocaleString()} — Download all classes together
              in a single print-ready PDF.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={onGenerate}>
              <RefreshCw size={14} />
              Regenerate
            </button>
            <button
              className="btn btn-primary"
              onClick={() => exportAllClassesPdf(timetable, config)}
            >
              <Download size={14} />
              Download All Classes (1 PDF)
            </button>
          </div>
        </div>

        <div className="pill-list" style={{ marginBottom: 18 }}>
          <button
            className={`pill-btn ${selectedClassId === 'ALL' ? 'active' : ''}`}
            onClick={() => setSelectedClassId('ALL')}
          >
            All Classes ({timetable.classTimetables.length})
          </button>
          {timetable.classTimetables.map((ct) => (
            <button
              key={ct.classId}
              className={`pill-btn ${selectedClassId === ct.classId ? 'active' : ''}`}
              onClick={() => setSelectedClassId(ct.classId)}
            >
              {ct.className}
            </button>
          ))}
        </div>

        {visibleTimetables.map((ct) => (
          <div
            key={ct.classId}
            style={{
              marginBottom: 28,
              paddingBottom: 24,
              borderBottom: '1px solid #e5e5e5',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                  Class {ct.className} — {ct.stream}
                </h3>
                <div className="muted" style={{ fontSize: 12 }}>
                  {ct.room} | Class Teacher: {ct.classTeacherName}
                </div>
              </div>
              <button
                className="btn btn-sm"
                onClick={() => exportAllClassesPdf(timetable, config, ct.classId)}
              >
                <Download size={13} />
                Download {ct.className} PDF
              </button>
            </div>

            <div className="table-wrap">
              <table className="timetable-grid" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Period / Time</th>
                    {config.activeDays.map((day) => (
                      <th key={day}>{day}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {config.schedule.map((slot) => {
                    if (slot.isBreak) {
                      return (
                        <tr key={slot.id} className="break-row">
                          <td className="time-col">
                            {slot.label}
                            <div className="mono" style={{ fontSize: 10.5, fontWeight: 400 }}>
                              {slot.startTime}–{slot.endTime}
                            </div>
                          </td>
                          <td colSpan={config.activeDays.length}>
                            — {slot.label.toUpperCase()} ({slot.startTime}–{slot.endTime}) —
                          </td>
                        </tr>
                      );
                    }

                    const pNum = slot.periodNumber!;
                    return (
                      <tr key={slot.id}>
                        <td className="time-col">
                          <div>{slot.label}</div>
                          <div className="mono" style={{ fontSize: 11, fontWeight: 400, color: '#555555' }}>
                            {slot.startTime}–{slot.endTime}
                          </div>
                        </td>
                        {config.activeDays.map((day) => {
                          const cell = ct.grid[day]?.[pNum];
                          if (!cell) {
                            return (
                              <td key={day}>
                                <span className="muted" style={{ fontSize: 11.5 }}>
                                  Free / Study
                                </span>
                              </td>
                            );
                          }

                          return (
                            <td key={day}>
                              <div className={cell.isAbsentUncovered ? 'cell-uncovered' : undefined}>
                                <div className="cell-subject">{cell.subjectName}</div>
                                <div className="cell-teacher">{cell.teacherName}</div>
                                {cell.isDoublePeriod && <span className="cell-tag">Lab / 2P</span>}
                                {cell.isSubstitution && <span className="cell-tag">Sub</span>}
                                {cell.isFixed && <span className="cell-tag">Fixed</span>}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>

      {timetable.substitutions.length > 0 && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>
            Absentee & Substitution Log
          </h3>
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Day</th>
                  <th>Period</th>
                  <th>Subject</th>
                  <th>Absent Teacher</th>
                  <th>Substitute Assigned</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {timetable.substitutions.map((sub, i) => (
                  <tr key={i}>
                    <td>{sub.className}</td>
                    <td>{sub.day}</td>
                    <td>Period {sub.periodNumber}</td>
                    <td>{sub.subjectName}</td>
                    <td>{sub.absentTeacherName}</td>
                    <td>{sub.substituteTeacherName ?? '— None Available —'}</td>
                    <td style={{ fontWeight: 600, textTransform: 'uppercase' }}>{sub.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
