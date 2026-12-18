export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export interface TimeSlot {
  id: string;
  label: string;        // e.g., "Period 1", "Short Break", "Lunch Break"
  startTime: string;    // e.g., "08:30"
  endTime: string;      // e.g., "09:15"
  isBreak: boolean;
  periodNumber?: number; // 1..N for teaching periods
}

export interface Teacher {
  id: string;
  name: string;
  code: string;         // Short code e.g. "RS", "AK"
  department: string;   // e.g. "Physics", "Mathematics"
  maxPeriodsPerDay: number;
  unavailableSlots: string[]; // format: `${day}:${periodNumber}`
}

export interface SubjectAssignment {
  id: string;
  subjectName: string;
  subjectCode: string;
  teacherId: string;
  periodsPerWeek: number;
  consecutivePeriods: 1 | 2; // 2 for lab/practical blocks
  preferMorning?: boolean;
}

export interface SchoolClass {
  id: string;
  name: string;         // e.g., "11-A"
  stream: string;       // e.g., "Science (PCM)"
  classTeacherId?: string;
  room: string;
  assignments: SubjectAssignment[];
}

export interface AbsenteeRecord {
  id: string;
  teacherId: string;
  days: DayOfWeek[] | 'ALL';
  substituteTeacherId?: string; // Optional manual override; otherwise auto-assigned
  reason?: string;
}

export interface FixedSlotRule {
  id: string;
  classId: string;
  day: DayOfWeek;
  periodNumber: number;
  label: string;        // e.g., "Assembly", "PT / Games", "Library"
  teacherId?: string;
}

export interface TimetableConstraints {
  avoidSameSubjectTwicePerDay: boolean;
  maxConsecutiveSameTeacher: number; // e.g., 3
  preferMorningForLabsOrCore: boolean;
  autoSubstituteAbsentees: boolean;
  allowDoublePeriodAcrossBreak: boolean;
}

export interface SchoolConfig {
  schoolName: string;
  academicYear: string;
  activeDays: DayOfWeek[];
  schedule: TimeSlot[];
  teachers: Teacher[];
  classes: SchoolClass[];
  absentees: AbsenteeRecord[];
  fixedSlots: FixedSlotRule[];
  constraints: TimetableConstraints;
}

export interface TimetableCell {
  day: DayOfWeek;
  periodNumber: number;
  subjectName: string;
  subjectCode: string;
  teacherId: string | null;
  teacherName: string;
  originalTeacherId?: string;
  originalTeacherName?: string;
  isSubstitution?: boolean;
  isAbsentUncovered?: boolean;
  isFixed?: boolean;
  isDoublePeriod?: boolean;
}

export interface ClassTimetable {
  classId: string;
  className: string;
  stream: string;
  room: string;
  classTeacherName: string;
  grid: Record<DayOfWeek, Record<number, TimetableCell | null>>;
}

export interface SubstitutionLogEntry {
  classId: string;
  className: string;
  day: DayOfWeek;
  periodNumber: number;
  subjectName: string;
  absentTeacherName: string;
  substituteTeacherName: string | null; // null = uncovered / free study
  status: 'substituted' | 'rescheduled' | 'uncovered';
}

export interface SolverWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface GeneratedTimetable {
  generatedAt: string;
  classTimetables: ClassTimetable[];
  substitutions: SubstitutionLogEntry[];
  warnings: SolverWarning[];
  stats: {
    totalSlotsScheduled: number;
    totalSlotsRequired: number;
    conflictsCount: number;
    substitutionsCount: number;
    uncoveredCount: number;
  };
}

export interface AuthUser {
  email: string;
  name: string;
  picture?: string;
  mode: 'google' | 'dev-preview';
}

export interface SheetsSyncStatus {
  hasCredentials: boolean;
  serviceAccountEmail: string | null;
  spreadsheetId: string;
  spreadsheetUrl: string | null;
  active: boolean;
  lastError: string | null;
}
