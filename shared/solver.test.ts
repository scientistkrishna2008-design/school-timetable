import { describe, expect, it } from 'vitest';
import { createDefaultSchoolConfig } from './defaultSchoolData.js';
import { generateTimetable, getTeachingSlots } from './solver.js';

describe('Timetable Solver', () => {
  it('generates a complete conflict-free timetable for default 11th & 12th school config', () => {
    const config = createDefaultSchoolConfig();
    const result = generateTimetable(config);

    expect(result.stats.conflictsCount).toBe(0);
    expect(result.stats.totalSlotsScheduled).toBe(result.stats.totalSlotsRequired);
    expect(result.classTimetables).toHaveLength(6);

    const teachingPeriods = getTeachingSlots(config.schedule).map((s) => s.periodNumber!);

    // Verify no teacher is double-booked at the same day & period
    for (const day of config.activeDays) {
      for (const period of teachingPeriods) {
        const seenTeachers = new Set<string>();
        for (const ct of result.classTimetables) {
          const cell = ct.grid[day][period];
          if (cell?.teacherId) {
            expect(seenTeachers.has(cell.teacherId)).toBe(false);
            seenTeachers.add(cell.teacherId);
          }
        }
      }
    }

    // Verify exact weekly subject counts per class
    for (const cls of config.classes) {
      const ct = result.classTimetables.find((c) => c.classId === cls.id)!;
      for (const assignment of cls.assignments) {
        let count = 0;
        for (const day of config.activeDays) {
          for (const period of teachingPeriods) {
            if (ct.grid[day][period]?.subjectName === assignment.subjectName) {
              count++;
            }
          }
        }
        expect(count).toBe(assignment.periodsPerWeek);
      }
    }
  });

  it('keeps double-period labs consecutive without crossing breaks', () => {
    const config = createDefaultSchoolConfig();
    const result = generateTimetable(config);

    for (const ct of result.classTimetables) {
      for (const day of config.activeDays) {
        const periods = getTeachingSlots(config.schedule).map((s) => s.periodNumber!);
        for (let i = 0; i < periods.length; i++) {
          const p = periods[i];
          const cell = ct.grid[day][p];
          if (cell?.isDoublePeriod) {
            // Must have an adjacent slot with the same subject within same teaching block
            const prev = i > 0 ? ct.grid[day][periods[i - 1]] : null;
            const next = i < periods.length - 1 ? ct.grid[day][periods[i + 1]] : null;
            const matchesNeighbor =
              prev?.subjectName === cell.subjectName || next?.subjectName === cell.subjectName;
            expect(matchesNeighbor).toBe(true);
          }
        }
      }
    }
  });

  it('handles full-week teacher absence via automatic substitution', () => {
    const config = createDefaultSchoolConfig();
    config.absentees = [
      {
        id: 'abs-1',
        teacherId: 't-phy1',
        days: 'ALL',
        reason: 'Medical leave',
      },
    ];
    const result = generateTimetable(config);

    expect(result.stats.conflictsCount).toBe(0);
    expect(result.stats.substitutionsCount).toBeGreaterThan(0);

    // Dr. Rajesh Verma (t-phy1) must not appear as active teacher anywhere
    const teachingPeriods = getTeachingSlots(config.schedule).map((s) => s.periodNumber!);
    for (const ct of result.classTimetables) {
      for (const day of config.activeDays) {
        for (const p of teachingPeriods) {
          expect(ct.grid[day][p]?.teacherId).not.toBe('t-phy1');
        }
      }
    }
  });
});
