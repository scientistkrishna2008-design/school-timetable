import { createDefaultSchoolConfig } from './defaultSchoolData.js';
import type {
  AbsenteeRecord,
  DayOfWeek,
  FixedSlotRule,
  GeneratedTimetable,
  SchoolClass,
  SchoolConfig,
  SubjectAssignment,
  Teacher,
  TimeSlot,
} from './types.js';

export const SHEET_TABS = [
  'Settings',
  'Timings',
  'Teachers',
  'Classes',
  'Subjects',
  'Absentees',
  'Fixed_Slots',
  'Generated_Timetable',
] as const;

const VALID_DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
}

function toBool(val: unknown, fallback = false): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === '0') return false;
  return fallback;
}

function parseDaysList(val: unknown): DayOfWeek[] {
  const tokens = String(val ?? '')
    .split(/[,;|]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const resolved: DayOfWeek[] = [];
  for (const tok of tokens) {
    const found = VALID_DAYS.find((d) => d.toLowerCase().startsWith(tok.slice(0, 3)));
    if (found && !resolved.includes(found)) resolved.push(found);
  }
  return resolved;
}

export function configToSheetRanges(
  config: SchoolConfig,
  lastTimetable: GeneratedTimetable | null
): Array<{ range: string; values: Array<Array<string | number | boolean>> }> {
  const settingsRows: Array<Array<string | number | boolean>> = [
    ['Key', 'Value'],
    ['schoolName', config.schoolName],
    ['academicYear', config.academicYear],
    ['activeDays', config.activeDays.join(', ')],
    ['avoidSameSubjectTwicePerDay', String(config.constraints.avoidSameSubjectTwicePerDay)],
    ['maxConsecutiveSameTeacher', String(config.constraints.maxConsecutiveSameTeacher)],
    ['preferMorningForLabsOrCore', String(config.constraints.preferMorningForLabsOrCore)],
    ['autoSubstituteAbsentees', String(config.constraints.autoSubstituteAbsentees)],
    ['allowDoublePeriodAcrossBreak', String(config.constraints.allowDoublePeriodAcrossBreak)],
    ['updatedAt', new Date().toISOString()],
  ];

  const timingRows: Array<Array<string | number | boolean>> = [
    ['id', 'label', 'startTime', 'endTime', 'isBreak', 'periodNumber'],
    ...config.schedule.map((s) => [
      s.id,
      s.label,
      s.startTime,
      s.endTime,
      String(s.isBreak),
      s.periodNumber ?? '',
    ]),
  ];

  const teacherRows: Array<Array<string | number | boolean>> = [
    ['id', 'name', 'code', 'department', 'maxPeriodsPerDay', 'unavailableSlots'],
    ...config.teachers.map((t) => [
      t.id,
      t.name,
      t.code,
      t.department,
      t.maxPeriodsPerDay,
      t.unavailableSlots.join(', '),
    ]),
  ];

  const classRows: Array<Array<string | number | boolean>> = [
    ['id', 'name', 'stream', 'room', 'classTeacherId'],
    ...config.classes.map((c) => [
      c.id,
      c.name,
      c.stream,
      c.room,
      c.classTeacherId ?? '',
    ]),
  ];

  const subjectRows: Array<Array<string | number | boolean>> = [
    [
      'id',
      'classId',
      'subjectName',
      'subjectCode',
      'teacherId',
      'periodsPerWeek',
      'consecutivePeriods',
      'preferMorning',
    ],
    ...config.classes.flatMap((c) =>
      c.assignments.map((a) => [
        a.id,
        c.id,
        a.subjectName,
        a.subjectCode,
        a.teacherId,
        a.periodsPerWeek,
        a.consecutivePeriods,
        String(Boolean(a.preferMorning)),
      ])
    ),
  ];

  const absenteeRows: Array<Array<string | number | boolean>> = [
    ['id', 'teacherId', 'days', 'substituteTeacherId', 'reason'],
    ...config.absentees.map((a) => [
      a.id,
      a.teacherId,
      a.days === 'ALL' ? 'ALL' : a.days.join(', '),
      a.substituteTeacherId ?? '',
      a.reason ?? '',
    ]),
  ];

  const fixedRows: Array<Array<string | number | boolean>> = [
    ['id', 'classId', 'day', 'periodNumber', 'label', 'teacherId'],
    ...config.fixedSlots.map((f) => [
      f.id,
      f.classId,
      f.day,
      f.periodNumber,
      f.label,
      f.teacherId ?? '',
    ]),
  ];

  const generatedRows: Array<Array<string | number | boolean>> = [
    ['Class', 'Day', 'Period', 'Time', 'Subject', 'Teacher', 'Notes'],
  ];

  if (lastTimetable) {
    const slotByPeriod = new Map<number, TimeSlot>();
    for (const s of config.schedule) {
      if (!s.isBreak && s.periodNumber != null) slotByPeriod.set(s.periodNumber, s);
    }

    for (const ct of lastTimetable.classTimetables) {
      for (const day of config.activeDays) {
        for (const slot of config.schedule) {
          if (slot.isBreak || slot.periodNumber == null) continue;
          const cell = ct.grid[day]?.[slot.periodNumber];
          const timeRange = `${slot.startTime}-${slot.endTime}`;
          if (!cell) {
            generatedRows.push([ct.className, day, slot.label, timeRange, 'Free / Study', '—', '']);
            continue;
          }
          const notes = [
            cell.isDoublePeriod ? 'Lab/2P' : '',
            cell.isSubstitution ? `Sub for ${cell.originalTeacherName}` : '',
            cell.isAbsentUncovered ? 'Uncovered' : '',
            cell.isFixed ? 'Fixed' : '',
          ]
            .filter(Boolean)
            .join('; ');
          generatedRows.push([
            ct.className,
            day,
            slot.label,
            timeRange,
            cell.subjectName,
            cell.teacherName,
            notes,
          ]);
        }
      }
    }
  }

  return [
    { range: 'Settings!A1', values: settingsRows },
    { range: 'Timings!A1', values: timingRows },
    { range: 'Teachers!A1', values: teacherRows },
    { range: 'Classes!A1', values: classRows },
    { range: 'Subjects!A1', values: subjectRows },
    { range: 'Absentees!A1', values: absenteeRows },
    { range: 'Fixed_Slots!A1', values: fixedRows },
    { range: 'Generated_Timetable!A1', values: generatedRows },
  ];
}

export function sheetRangesToConfig(
  rangesByTab: Record<string, string[][]>
): { config: SchoolConfig; isEmptySheet: boolean } {
  const defaults = createDefaultSchoolConfig();

  const teacherRows = (rangesByTab.Teachers ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));
  const classRows = (rangesByTab.Classes ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));

  if (teacherRows.length === 0 && classRows.length === 0) {
    return { config: defaults, isEmptySheet: true };
  }

  const settingsMap = new Map<string, string>();
  for (const row of (rangesByTab.Settings ?? []).slice(1)) {
    if (row[0]) settingsMap.set(row[0].trim(), String(row[1] ?? '').trim());
  }

  const parsedDays = parseDaysList(settingsMap.get('activeDays'));
  const activeDays = parsedDays.length > 0 ? parsedDays : defaults.activeDays;

  const timingRows = (rangesByTab.Timings ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));
  let periodCounter = 1;
  const schedule: TimeSlot[] =
    timingRows.length > 0
      ? timingRows.map((row, idx) => {
          const isBreak = toBool(row[4], false);
          const explicitPeriod = Number(row[5]);
          const periodNumber = isBreak
            ? undefined
            : Number.isFinite(explicitPeriod) && explicitPeriod > 0
              ? explicitPeriod
              : periodCounter++;
          if (!isBreak && periodNumber != null) {
            periodCounter = Math.max(periodCounter, periodNumber + 1);
          }
          return {
            id: row[0]?.trim() || `slot-${idx + 1}`,
            label: row[1]?.trim() || (isBreak ? 'Break' : `Period ${periodNumber}`),
            startTime: row[2]?.trim() || '08:30',
            endTime: row[3]?.trim() || '09:15',
            isBreak,
            periodNumber,
          };
        })
      : defaults.schedule;

  const teachers: Teacher[] = teacherRows.map((row, idx) => {
    const name = row[1]?.trim() || row[0]?.trim() || `Teacher ${idx + 1}`;
    return {
      id: row[0]?.trim() || `t-sheet-${idx + 1}`,
      name,
      code: (row[2]?.trim() || name.slice(0, 2)).toUpperCase(),
      department: row[3]?.trim() || 'General',
      maxPeriodsPerDay: Math.max(1, Number(row[4]) || 5),
      unavailableSlots: String(row[5] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  });

  const resolveTeacherId = (token: string | undefined): string => {
    const t = (token ?? '').trim();
    if (!t) return teachers[0]?.id ?? '';
    const byId = teachers.find((x) => x.id === t);
    if (byId) return byId.id;
    const lower = t.toLowerCase();
    const byCodeOrName = teachers.find(
      (x) => x.code.toLowerCase() === lower || x.name.toLowerCase() === lower
    );
    return byCodeOrName?.id ?? t;
  };

  const classes: SchoolClass[] = classRows.map((row, idx) => {
    const name = row[1]?.trim() || row[0]?.trim() || `Class-${idx + 1}`;
    const id = row[0]?.trim() || name.replace(/\s+/g, '-');
    const ctToken = row[4]?.trim();
    return {
      id,
      name,
      stream: row[2]?.trim() || 'General',
      room: row[3]?.trim() || 'Room',
      classTeacherId: ctToken ? resolveTeacherId(ctToken) : undefined,
      assignments: [],
    };
  });

  const classById = new Map<string, SchoolClass>();
  for (const c of classes) {
    classById.set(c.id, c);
    classById.set(c.name.toLowerCase(), c);
  }

  const subjectRows = (rangesByTab.Subjects ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));
  subjectRows.forEach((row, idx) => {
    const classToken = (row[1] ?? '').trim();
    const cls = classById.get(classToken) ?? classById.get(classToken.toLowerCase());
    if (!cls) return;
    const subjectName = row[2]?.trim() || 'Subject';
    const assignment: SubjectAssignment = {
      id: row[0]?.trim() || `${cls.id}-subj-${idx + 1}`,
      subjectName,
      subjectCode: (row[3]?.trim() || subjectName.slice(0, 4)).toUpperCase(),
      teacherId: resolveTeacherId(row[4]),
      periodsPerWeek: Math.max(0, Number(row[5]) || 0),
      consecutivePeriods: Number(row[6]) === 2 ? 2 : 1,
      preferMorning: toBool(row[7], false),
    };
    cls.assignments.push(assignment);
  });

  const absenteeRows = (rangesByTab.Absentees ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));
  const absentees: AbsenteeRecord[] = absenteeRows.map((row, idx) => {
    const rawDays = (row[2] ?? 'ALL').trim();
    const days: DayOfWeek[] | 'ALL' =
      rawDays.toUpperCase() === 'ALL' ? 'ALL' : parseDaysList(rawDays);
    const subToken = row[3]?.trim();
    return {
      id: row[0]?.trim() || `abs-sheet-${idx + 1}`,
      teacherId: resolveTeacherId(row[1]),
      days: days === 'ALL' || days.length > 0 ? days : 'ALL',
      substituteTeacherId: subToken ? resolveTeacherId(subToken) : undefined,
      reason: row[4]?.trim() || undefined,
    };
  });

  const fixedRows = (rangesByTab.Fixed_Slots ?? []).slice(1).filter((r) => r.some((c) => c?.trim()));
  const fixedSlots: FixedSlotRule[] = fixedRows
    .map((row, idx): FixedSlotRule | null => {
      const cls =
        classById.get((row[1] ?? '').trim()) ??
        classById.get((row[1] ?? '').trim().toLowerCase());
      const days = parseDaysList(row[2]);
      if (!cls || days.length === 0) return null;
      const teacherToken = row[5]?.trim();
      return {
        id: row[0]?.trim() || `fix-sheet-${idx + 1}`,
        classId: cls.id,
        day: days[0],
        periodNumber: Math.max(1, Number(row[3]) || 1),
        label: row[4]?.trim() || 'Fixed Slot',
        teacherId: teacherToken ? resolveTeacherId(teacherToken) : undefined,
      };
    })
    .filter((f): f is FixedSlotRule => Boolean(f));

  return {
    isEmptySheet: false,
    config: {
      schoolName: settingsMap.get('schoolName') || defaults.schoolName,
      academicYear: settingsMap.get('academicYear') || defaults.academicYear,
      activeDays,
      schedule,
      teachers,
      classes,
      absentees,
      fixedSlots,
      constraints: {
        avoidSameSubjectTwicePerDay: toBool(
          settingsMap.get('avoidSameSubjectTwicePerDay'),
          defaults.constraints.avoidSameSubjectTwicePerDay
        ),
        maxConsecutiveSameTeacher: Math.max(
          1,
          Number(settingsMap.get('maxConsecutiveSameTeacher')) ||
            defaults.constraints.maxConsecutiveSameTeacher
        ),
        preferMorningForLabsOrCore: toBool(
          settingsMap.get('preferMorningForLabsOrCore'),
          defaults.constraints.preferMorningForLabsOrCore
        ),
        autoSubstituteAbsentees: toBool(
          settingsMap.get('autoSubstituteAbsentees'),
          defaults.constraints.autoSubstituteAbsentees
        ),
        allowDoublePeriodAcrossBreak: toBool(
          settingsMap.get('allowDoublePeriodAcrossBreak'),
          defaults.constraints.allowDoublePeriodAcrossBreak
        ),
      },
    },
  };
}
