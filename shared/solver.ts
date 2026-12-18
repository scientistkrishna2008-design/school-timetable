import type {
  AbsenteeRecord,
  ClassTimetable,
  DayOfWeek,
  GeneratedTimetable,
  SchoolClass,
  SchoolConfig,
  SolverWarning,
  SubstitutionLogEntry,
  Teacher,
  TimeSlot,
  TimetableCell,
} from './types.js';

interface TaskUnit {
  id: string;
  classId: string;
  className: string;
  assignmentId: string;
  subjectName: string;
  subjectCode: string;
  teacherId: string;
  length: 1 | 2;
  preferMorning: boolean;
  totalSubjectPeriods: number;
  teacherWeeklyLoad: number;
}

interface CandidatePlacement {
  day: DayOfWeek;
  periods: number[];
  score: number;
}

export function getTeachingSlots(schedule: TimeSlot[]): TimeSlot[] {
  return schedule.filter((s) => !s.isBreak && typeof s.periodNumber === 'number');
}

export function getDoublePeriodPairs(
  schedule: TimeSlot[],
  allowAcrossBreak: boolean
): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  if (allowAcrossBreak) {
    const teaching = getTeachingSlots(schedule);
    for (let i = 0; i < teaching.length - 1; i++) {
      const p1 = teaching[i].periodNumber!;
      const p2 = teaching[i + 1].periodNumber!;
      pairs.push([p1, p2]);
    }
    return pairs;
  }

  for (let i = 0; i < schedule.length - 1; i++) {
    const a = schedule[i];
    const b = schedule[i + 1];
    if (!a.isBreak && !b.isBreak && a.periodNumber != null && b.periodNumber != null) {
      pairs.push([a.periodNumber, b.periodNumber]);
    }
  }
  return pairs;
}

function isTeacherAbsentOnDay(
  teacherId: string,
  day: DayOfWeek,
  absentees: AbsenteeRecord[]
): AbsenteeRecord | undefined {
  return absentees.find(
    (abs) => abs.teacherId === teacherId && (abs.days === 'ALL' || abs.days.includes(day))
  );
}

function createEmptyGrid(
  activeDays: DayOfWeek[],
  teachingPeriods: number[]
): Record<DayOfWeek, Record<number, TimetableCell | null>> {
  const grid = {} as Record<DayOfWeek, Record<number, TimetableCell | null>>;
  for (const day of activeDays) {
    grid[day] = {};
    for (const p of teachingPeriods) {
      grid[day][p] = null;
    }
  }
  return grid;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function generateTimetable(config: SchoolConfig): GeneratedTimetable {
  const warnings: SolverWarning[] = [];
  const substitutions: SubstitutionLogEntry[] = [];

  const teachingSlots = getTeachingSlots(config.schedule);
  const teachingPeriods = teachingSlots.map((s) => s.periodNumber!);
  const totalSlotsPerClass = config.activeDays.length * teachingPeriods.length;
  const doublePairs = getDoublePeriodPairs(
    config.schedule,
    config.constraints.allowDoublePeriodAcrossBreak
  );

  const teacherMap = new Map<string, Teacher>();
  for (const t of config.teachers) {
    teacherMap.set(t.id, t);
  }

  const classMap = new Map<string, SchoolClass>();
  for (const c of config.classes) {
    classMap.set(c.id, c);
  }

  // Validate class period counts
  let totalSlotsRequired = 0;
  for (const cls of config.classes) {
    const fixedCount = config.fixedSlots.filter((f) => f.classId === cls.id).length;
    const assignedSum = cls.assignments.reduce((sum, a) => sum + a.periodsPerWeek, 0);
    totalSlotsRequired += assignedSum + fixedCount;
    if (assignedSum + fixedCount > totalSlotsPerClass) {
      warnings.push({
        severity: 'error',
        message: `Class ${cls.name} has ${assignedSum + fixedCount} periods assigned, which exceeds the ${totalSlotsPerClass} weekly slots available.`,
      });
    } else if (assignedSum + fixedCount < totalSlotsPerClass) {
      warnings.push({
        severity: 'info',
        message: `Class ${cls.name} has ${assignedSum + fixedCount} of ${totalSlotsPerClass} weekly periods assigned (${totalSlotsPerClass - assignedSum - fixedCount} free/study periods).`,
      });
    }
  }

  // Calculate teacher loads
  const teacherWeeklyLoad = new Map<string, number>();
  for (const cls of config.classes) {
    for (const a of cls.assignments) {
      teacherWeeklyLoad.set(a.teacherId, (teacherWeeklyLoad.get(a.teacherId) ?? 0) + a.periodsPerWeek);
    }
  }

  for (const [teacherId, load] of teacherWeeklyLoad.entries()) {
    const teacher = teacherMap.get(teacherId);
    if (!teacher) continue;
    const absRec = config.absentees.find((a) => a.teacherId === teacherId);
    const absentDayCount = absRec
      ? absRec.days === 'ALL'
        ? config.activeDays.length
        : absRec.days.filter((d) => config.activeDays.includes(d)).length
      : 0;
    const presentDays = Math.max(0, config.activeDays.length - absentDayCount);
    const capacity = presentDays * teacher.maxPeriodsPerDay;
    if (absentDayCount > 0 && load > capacity) {
      warnings.push({
        severity: 'warning',
        message: `${teacher.name} has ${load} periods/week but is present ${presentDays} day(s) (capacity ${capacity}). Excess periods will be routed to substitute teachers.`,
      });
    } else if (load > totalSlotsPerClass) {
      warnings.push({
        severity: 'error',
        message: `${teacher.name} is assigned ${load} periods/week, exceeding total school slots (${totalSlotsPerClass}).`,
      });
    }
  }

  // Build task units
  const baseTasks: TaskUnit[] = [];
  for (const cls of config.classes) {
    for (const a of cls.assignments) {
      if (a.periodsPerWeek <= 0) continue;
      let remaining = a.periodsPerWeek;
      let idx = 0;
      if (a.consecutivePeriods === 2) {
        while (remaining >= 2) {
          baseTasks.push({
            id: `${cls.id}:${a.id}:d${idx++}`,
            classId: cls.id,
            className: cls.name,
            assignmentId: a.id,
            subjectName: a.subjectName,
            subjectCode: a.subjectCode,
            teacherId: a.teacherId,
            length: 2,
            preferMorning: Boolean(a.preferMorning || config.constraints.preferMorningForLabsOrCore),
            totalSubjectPeriods: a.periodsPerWeek,
            teacherWeeklyLoad: teacherWeeklyLoad.get(a.teacherId) ?? 0,
          });
          remaining -= 2;
        }
      }
      while (remaining >= 1) {
        baseTasks.push({
          id: `${cls.id}:${a.id}:s${idx++}`,
          classId: cls.id,
          className: cls.name,
          assignmentId: a.id,
          subjectName: a.subjectName,
          subjectCode: a.subjectCode,
          teacherId: a.teacherId,
          length: 1,
          preferMorning: Boolean(a.preferMorning),
          totalSubjectPeriods: a.periodsPerWeek,
          teacherWeeklyLoad: teacherWeeklyLoad.get(a.teacherId) ?? 0,
        });
        remaining -= 1;
      }
    }
  }

  // Run multiple seeds and keep the best conflict-free (or minimum-conflict) schedule
  let bestResult: {
    grids: Map<string, Record<DayOfWeek, Record<number, TimetableCell | null>>>;
    unplaced: TaskUnit[];
    softPenalty: number;
    deferredAbsences: Array<{ classId: string; day: DayOfWeek; period: number; task: TaskUnit }>;
  } | null = null;

  const MAX_ATTEMPTS = 8;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rand = seededRandom(104729 + attempt * 7919);
    const result = runSingleSolveAttempt(
      config,
      baseTasks,
      teachingPeriods,
      doublePairs,
      teacherMap,
      rand
    );

    if (
      !bestResult ||
      result.unplaced.length < bestResult.unplaced.length ||
      (result.unplaced.length === bestResult.unplaced.length &&
        result.deferredAbsences.length < bestResult.deferredAbsences.length) ||
      (result.unplaced.length === bestResult.unplaced.length &&
        result.deferredAbsences.length === bestResult.deferredAbsences.length &&
        result.softPenalty < bestResult.softPenalty)
    ) {
      bestResult = result;
    }

    if (result.unplaced.length === 0 && result.deferredAbsences.length === 0 && result.softPenalty === 0) {
      break;
    }
  }

  const finalGrids = bestResult!.grids;

  // Report any completely unplaced tasks
  for (const task of bestResult!.unplaced) {
    warnings.push({
      severity: 'error',
      message: `Could not find an available slot for ${task.className} — ${task.subjectName} (${teacherMap.get(task.teacherId)?.name ?? 'Unknown teacher'}).`,
    });
  }

  // Track teacher occupancy across all classes for substitution pass
  const teacherBusy = new Set<string>(); // `${teacherId}:${day}:${period}`
  const teacherDayCount = new Map<string, number>(); // `${teacherId}:${day}`
  for (const cls of config.classes) {
    const grid = finalGrids.get(cls.id)!;
    for (const day of config.activeDays) {
      for (const p of teachingPeriods) {
        const cell = grid[day][p];
        if (cell?.teacherId && !cell.isAbsentUncovered) {
          teacherBusy.add(`${cell.teacherId}:${day}:${p}`);
          const key = `${cell.teacherId}:${day}`;
          teacherDayCount.set(key, (teacherDayCount.get(key) ?? 0) + 1);
        }
      }
    }
  }

  // Resolve absent teacher slots via substitution (either manual substitute or auto-pick)
  let substitutionsCount = 0;
  let uncoveredCount = 0;

  for (const cls of config.classes) {
    const grid = finalGrids.get(cls.id)!;
    for (const day of config.activeDays) {
      for (const p of teachingPeriods) {
        const cell = grid[day][p];
        if (!cell || !cell.teacherId) continue;

        const absRec = isTeacherAbsentOnDay(cell.teacherId, day, config.absentees);
        if (!absRec) continue;

        const absentTeacher = teacherMap.get(cell.teacherId);
        const absentTeacherName = absentTeacher?.name ?? cell.teacherName;

        // Free this absent teacher from busy set so logic stays clean
        teacherBusy.delete(`${cell.teacherId}:${day}:${p}`);

        let chosenSub: Teacher | undefined;
        if (config.constraints.autoSubstituteAbsentees || absRec.substituteTeacherId) {
          if (absRec.substituteTeacherId) {
            const manual = teacherMap.get(absRec.substituteTeacherId);
            if (
              manual &&
              !isTeacherAbsentOnDay(manual.id, day, config.absentees) &&
              !teacherBusy.has(`${manual.id}:${day}:${p}`) &&
              !manual.unavailableSlots.includes(`${day}:${p}`)
            ) {
              chosenSub = manual;
            }
          }

          if (!chosenSub && config.constraints.autoSubstituteAbsentees) {
            const candidates = config.teachers
              .filter((cand) => {
                if (cand.id === cell.teacherId) return false;
                if (isTeacherAbsentOnDay(cand.id, day, config.absentees)) return false;
                if (teacherBusy.has(`${cand.id}:${day}:${p}`)) return false;
                if (cand.unavailableSlots.includes(`${day}:${p}`)) return false;
                const dailyLoad = teacherDayCount.get(`${cand.id}:${day}`) ?? 0;
                return dailyLoad < cand.maxPeriodsPerDay;
              })
              .sort((a, b) => {
                // 1. Same department first
                const aSameDept = absentTeacher && a.department === absentTeacher.department ? 0 : 1;
                const bSameDept = absentTeacher && b.department === absentTeacher.department ? 0 : 1;
                if (aSameDept !== bSameDept) return aSameDept - bSameDept;
                // 2. Lowest load today
                const aLoad = teacherDayCount.get(`${a.id}:${day}`) ?? 0;
                const bLoad = teacherDayCount.get(`${b.id}:${day}`) ?? 0;
                if (aLoad !== bLoad) return aLoad - bLoad;
                return a.name.localeCompare(b.name);
              });

            chosenSub = candidates[0];
          }
        }

        if (chosenSub) {
          teacherBusy.add(`${chosenSub.id}:${day}:${p}`);
          teacherDayCount.set(`${chosenSub.id}:${day}`, (teacherDayCount.get(`${chosenSub.id}:${day}`) ?? 0) + 1);
          grid[day][p] = {
            ...cell,
            originalTeacherId: cell.teacherId,
            originalTeacherName: absentTeacherName,
            teacherId: chosenSub.id,
            teacherName: `${chosenSub.name} (Sub)`,
            isSubstitution: true,
            isAbsentUncovered: false,
          };
          substitutionsCount++;
          substitutions.push({
            classId: cls.id,
            className: cls.name,
            day,
            periodNumber: p,
            subjectName: cell.subjectName,
            absentTeacherName,
            substituteTeacherName: chosenSub.name,
            status: 'substituted',
          });
        } else {
          grid[day][p] = {
            ...cell,
            originalTeacherId: cell.teacherId,
            originalTeacherName: absentTeacherName,
            teacherId: null,
            teacherName: `Uncovered (${absentTeacherName} Absent)`,
            isSubstitution: false,
            isAbsentUncovered: true,
          };
          uncoveredCount++;
          substitutions.push({
            classId: cls.id,
            className: cls.name,
            day,
            periodNumber: p,
            subjectName: cell.subjectName,
            absentTeacherName,
            substituteTeacherName: null,
            status: 'uncovered',
          });
        }
      }
    }
  }

  if (uncoveredCount > 0) {
    warnings.push({
      severity: 'warning',
      message: `${uncoveredCount} period(s) have an absent teacher with no available substitute.`,
    });
  }

  // Build final ClassTimetable array and count scheduled slots
  let totalSlotsScheduled = 0;
  const classTimetables: ClassTimetable[] = config.classes.map((cls) => {
    const grid = finalGrids.get(cls.id)!;
    for (const day of config.activeDays) {
      for (const p of teachingPeriods) {
        if (grid[day][p] !== null) {
          totalSlotsScheduled++;
        }
      }
    }
    const ct = cls.classTeacherId ? teacherMap.get(cls.classTeacherId)?.name ?? '—' : '—';
    return {
      classId: cls.id,
      className: cls.name,
      stream: cls.stream,
      room: cls.room,
      classTeacherName: ct,
      grid,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    classTimetables,
    substitutions,
    warnings,
    stats: {
      totalSlotsScheduled,
      totalSlotsRequired,
      conflictsCount: bestResult!.unplaced.length,
      substitutionsCount,
      uncoveredCount,
    },
  };
}

function runSingleSolveAttempt(
  config: SchoolConfig,
  baseTasks: TaskUnit[],
  teachingPeriods: number[],
  doublePairs: Array<[number, number]>,
  teacherMap: Map<string, Teacher>,
  rand: () => number
) {
  const grids = new Map<string, Record<DayOfWeek, Record<number, TimetableCell | null>>>();
  for (const cls of config.classes) {
    grids.set(cls.id, createEmptyGrid(config.activeDays, teachingPeriods));
  }

  // Teacher occupancy: `${teacherId}:${day}:${period}` -> classId
  const teacherBusy = new Map<string, string>();
  const teacherDayCount = new Map<string, number>();

  // Place fixed slots first
  for (const fixed of config.fixedSlots) {
    const grid = grids.get(fixed.classId);
    if (!grid || !grid[fixed.day] || !(fixed.periodNumber in grid[fixed.day])) continue;
    const teacher = fixed.teacherId ? teacherMap.get(fixed.teacherId) : undefined;
    grid[fixed.day][fixed.periodNumber] = {
      day: fixed.day,
      periodNumber: fixed.periodNumber,
      subjectName: fixed.label,
      subjectCode: fixed.label.slice(0, 5).toUpperCase(),
      teacherId: teacher?.id ?? null,
      teacherName: teacher?.name ?? '—',
      isFixed: true,
    };
    if (teacher) {
      teacherBusy.set(`${teacher.id}:${fixed.day}:${fixed.periodNumber}`, fixed.classId);
      const key = `${teacher.id}:${fixed.day}`;
      teacherDayCount.set(key, (teacherDayCount.get(key) ?? 0) + 1);
    }
  }

  // Sort tasks: double periods first, then higher teacher weekly load, then morning pref, with slight jitter
  const tasks = [...baseTasks].sort((a, b) => {
    if (a.length !== b.length) return b.length - a.length;
    if (a.teacherWeeklyLoad !== b.teacherWeeklyLoad) return b.teacherWeeklyLoad - a.teacherWeeklyLoad;
    if (a.preferMorning !== b.preferMorning) return a.preferMorning ? -1 : 1;
    return rand() - 0.5;
  });

  const unplaced: TaskUnit[] = [];
  const deferredAbsences: Array<{ classId: string; day: DayOfWeek; period: number; task: TaskUnit }> = [];
  let softPenalty = 0;

  const midPeriodIndex = Math.ceil(teachingPeriods.length / 2);
  const morningCutoff = teachingPeriods[Math.min(midPeriodIndex, teachingPeriods.length - 1)] ?? 4;

  const canPlace = (
    task: TaskUnit,
    day: DayOfWeek,
    periods: number[],
    options: {
      allowSameSubjectTwice: boolean;
      allowExtraDailyLoad: boolean;
      allowAbsentTeacher: boolean;
      allowOverConsecutive: boolean;
    }
  ): boolean => {
    const grid = grids.get(task.classId)!;
    const teacher = teacherMap.get(task.teacherId);
    if (!teacher) return false;

    const absent = Boolean(isTeacherAbsentOnDay(task.teacherId, day, config.absentees));
    if (absent && !options.allowAbsentTeacher) return false;

    for (const p of periods) {
      if (grid[day][p] !== null) return false;
      if (!absent && teacherBusy.has(`${task.teacherId}:${day}:${p}`)) return false;
      if (teacher.unavailableSlots.includes(`${day}:${p}`)) return false;
    }

    // Check max periods/day
    if (!absent && !options.allowExtraDailyLoad) {
      const currentDayLoad = teacherDayCount.get(`${task.teacherId}:${day}`) ?? 0;
      if (currentDayLoad + periods.length > teacher.maxPeriodsPerDay) return false;
    }

    // Check consecutive periods for same teacher
    if (!absent && !options.allowOverConsecutive) {
      const maxCons = config.constraints.maxConsecutiveSameTeacher;
      if (maxCons > 0) {
        let streak = 0;
        for (const p of teachingPeriods) {
          const isOccupiedNow =
            periods.includes(p) || teacherBusy.has(`${task.teacherId}:${day}:${p}`);
          if (isOccupiedNow) {
            streak++;
            if (streak > maxCons) return false;
          } else {
            streak = 0;
          }
        }
      }
    }

    // Avoid same subject twice on a single day (unless subject quota > active days)
    if (
      config.constraints.avoidSameSubjectTwicePerDay &&
      !options.allowSameSubjectTwice &&
      task.length === 1 &&
      task.totalSubjectPeriods <= config.activeDays.length
    ) {
      for (const p of teachingPeriods) {
        const existing = grid[day][p];
        if (existing && existing.subjectName === task.subjectName && !existing.isDoublePeriod) {
          return false;
        }
      }
    }

    return true;
  };

  const scoreCandidate = (task: TaskUnit, day: DayOfWeek, periods: number[]): number => {
    const grid = grids.get(task.classId)!;
    let score = rand() * 0.5;

    // Penalize having the same subject on this day already (spread across days)
    let sameSubjToday = 0;
    for (const p of teachingPeriods) {
      if (grid[day][p]?.subjectName === task.subjectName) sameSubjToday++;
    }
    score -= sameSubjToday * 20;

    // Balance teacher load across days
    const tLoadToday = teacherDayCount.get(`${task.teacherId}:${day}`) ?? 0;
    score -= tLoadToday * 3;

    // Morning preference
    const avgP = periods.reduce((s, p) => s + p, 0) / periods.length;
    if (task.preferMorning) {
      score += avgP <= morningCutoff ? 6 : -4;
    }

    // Slightly prefer earlier periods in general so classes don't have random gaps in morning
    score -= avgP * 0.4;

    // Avoid creating gaps inside a class day (prefer contiguous filled slots)
    const filledPeriods = teachingPeriods.filter((p) => grid[day][p] !== null);
    if (filledPeriods.length > 0) {
      const minF = Math.min(...filledPeriods);
      const maxF = Math.max(...filledPeriods);
      if (periods.some((p) => p === minF - 1 || p === maxF + 1)) {
        score += 2;
      }
    }

    return score;
  };

  const placeTask = (task: TaskUnit, day: DayOfWeek, periods: number[]): void => {
    const grid = grids.get(task.classId)!;
    const teacher = teacherMap.get(task.teacherId);
    for (const p of periods) {
      grid[day][p] = {
        day,
        periodNumber: p,
        subjectName: task.subjectName,
        subjectCode: task.subjectCode,
        teacherId: task.teacherId,
        teacherName: teacher?.name ?? 'Unknown',
        isDoublePeriod: task.length === 2,
      };
      teacherBusy.set(`${task.teacherId}:${day}:${p}`, task.classId);
    }
    teacherDayCount.set(
      `${task.teacherId}:${day}`,
      (teacherDayCount.get(`${task.teacherId}:${day}`) ?? 0) + periods.length
    );
  };

  const findBestPlacement = (
    task: TaskUnit,
    options: {
      allowSameSubjectTwice: boolean;
      allowExtraDailyLoad: boolean;
      allowAbsentTeacher: boolean;
      allowOverConsecutive: boolean;
    }
  ): CandidatePlacement | null => {
    const candidates: CandidatePlacement[] = [];
    for (const day of config.activeDays) {
      if (task.length === 2) {
        for (const [p1, p2] of doublePairs) {
          if (canPlace(task, day, [p1, p2], options)) {
            candidates.push({ day, periods: [p1, p2], score: scoreCandidate(task, day, [p1, p2]) });
          }
        }
      } else {
        for (const p of teachingPeriods) {
          if (canPlace(task, day, [p], options)) {
            candidates.push({ day, periods: [p], score: scoreCandidate(task, day, [p]) });
          }
        }
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  };

  // Swap repair for single-period tasks: move an existing cell in `task.classId` to an empty slot
  // so `task` can take the vacated slot
  const trySwapRepair = (task: TaskUnit): boolean => {
    if (task.length !== 1) return false;
    const grid = grids.get(task.classId)!;

    // Collect empty slots in this class
    const emptySlots: Array<{ day: DayOfWeek; p: number }> = [];
    for (const day of config.activeDays) {
      for (const p of teachingPeriods) {
        if (grid[day][p] === null) emptySlots.push({ day, p });
      }
    }

    for (const day of config.activeDays) {
      if (isTeacherAbsentOnDay(task.teacherId, day, config.absentees)) continue;
      for (const p of teachingPeriods) {
        const blocker = grid[day][p];
        if (!blocker || blocker.isFixed || blocker.isDoublePeriod || !blocker.teacherId) continue;

        // Check if our task's teacher is free at (day, p)
        const taskTeacher = teacherMap.get(task.teacherId);
        if (!taskTeacher) continue;
        if (teacherBusy.has(`${task.teacherId}:${day}:${p}`)) continue;
        if (taskTeacher.unavailableSlots.includes(`${day}:${p}`)) continue;

        // Can the blocker move to any empty slot in this class?
        const blockerTeacher = teacherMap.get(blocker.teacherId);
        if (!blockerTeacher) continue;

        for (const target of emptySlots) {
          if (isTeacherAbsentOnDay(blocker.teacherId, target.day, config.absentees)) continue;
          if (teacherBusy.has(`${blocker.teacherId}:${target.day}:${target.p}`)) continue;
          if (blockerTeacher.unavailableSlots.includes(`${target.day}:${target.p}`)) continue;

          // Perform swap!
          teacherBusy.delete(`${blocker.teacherId}:${day}:${p}`);
          teacherDayCount.set(
            `${blocker.teacherId}:${day}`,
            Math.max(0, (teacherDayCount.get(`${blocker.teacherId}:${day}`) ?? 1) - 1)
          );

          grid[target.day][target.p] = {
            ...blocker,
            day: target.day,
            periodNumber: target.p,
          };
          teacherBusy.set(`${blocker.teacherId}:${target.day}:${target.p}`, task.classId);
          teacherDayCount.set(
            `${blocker.teacherId}:${target.day}`,
            (teacherDayCount.get(`${blocker.teacherId}:${target.day}`) ?? 0) + 1
          );

          grid[day][p] = null;
          placeTask(task, day, [p]);
          return true;
        }
      }
    }

    return false;
  };

  // Multi-tier placement pass
  const deferredTasks: TaskUnit[] = [];

  for (const task of tasks) {
    const strict = findBestPlacement(task, {
      allowSameSubjectTwice: false,
      allowExtraDailyLoad: false,
      allowAbsentTeacher: false,
      allowOverConsecutive: false,
    });
    if (strict) {
      placeTask(task, strict.day, strict.periods);
      continue;
    }
    deferredTasks.push(task);
  }

  for (const task of deferredTasks) {
    if (trySwapRepair(task)) {
      continue;
    }

    const relaxedTiers: Array<{
      opts: {
        allowSameSubjectTwice: boolean;
        allowExtraDailyLoad: boolean;
        allowAbsentTeacher: boolean;
        allowOverConsecutive: boolean;
      };
      penalty: number;
    }> = [
      {
        opts: {
          allowSameSubjectTwice: true,
          allowExtraDailyLoad: false,
          allowAbsentTeacher: false,
          allowOverConsecutive: false,
        },
        penalty: 5,
      },
      {
        opts: {
          allowSameSubjectTwice: true,
          allowExtraDailyLoad: false,
          allowAbsentTeacher: false,
          allowOverConsecutive: true,
        },
        penalty: 10,
      },
      {
        opts: {
          allowSameSubjectTwice: true,
          allowExtraDailyLoad: true,
          allowAbsentTeacher: false,
          allowOverConsecutive: true,
        },
        penalty: 20,
      },
      {
        opts: {
          allowSameSubjectTwice: true,
          allowExtraDailyLoad: true,
          allowAbsentTeacher: true,
          allowOverConsecutive: true,
        },
        penalty: 40,
      },
    ];

    let placed = false;
    for (const tier of relaxedTiers) {
      const candidate = findBestPlacement(task, tier.opts);
      if (candidate) {
        placeTask(task, candidate.day, candidate.periods);
        softPenalty += tier.penalty;
        if (tier.opts.allowAbsentTeacher) {
          for (const p of candidate.periods) {
            deferredAbsences.push({ classId: task.classId, day: candidate.day, period: p, task });
          }
        }
        placed = true;
        break;
      }
    }

    // Last-resort split of a double period if consecutive slots were all blocked
    if (!placed && task.length === 2) {
      let splitPlaced = 0;
      for (let i = 0; i < 2; i++) {
        const singleTask: TaskUnit = { ...task, id: `${task.id}:split${i}`, length: 1 };
        const cand = findBestPlacement(singleTask, {
          allowSameSubjectTwice: true,
          allowExtraDailyLoad: true,
          allowAbsentTeacher: true,
          allowOverConsecutive: true,
        });
        if (cand) {
          placeTask(singleTask, cand.day, cand.periods);
          softPenalty += 30;
          splitPlaced++;
        }
      }
      if (splitPlaced === 2) placed = true;
    }

    if (!placed) {
      unplaced.push(task);
    }
  }

  return { grids, unplaced, softPenalty, deferredAbsences };
}
