import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import {
  currentPlan,
  daysPerWeek,
  doneToday,
  focusOfReps,
  nextPlanned,
  programDaysPerWeek,
  programDrafts,
  programEquipment,
  programRoutineNames,
  PROGRAMS,
  routineFocus,
} from '@/features/workouts/programs';
import { RoutineDraftSchema } from '@/features/workouts/schemas';
import { ROUTINE_TEMPLATES } from '@/features/workouts/templates';
import type { Routine, RoutineExercise, SetTarget } from '@/features/workouts/types';
import type { DayKey, Weekday } from '@/utils/dates';

import { session, snapshot } from '../../helpers/factories';

const catalog = new Map(EXERCISE_CATALOG.map((e) => [e.id, e]));
const day = (d: string) => d as DayKey;
// 2026-12-17 is a Thursday.
const THURSDAY = day('2026-12-17');

let n = 0;
function routine(name: string, weekdays: Weekday[], extra: Partial<Routine> = {}): Routine {
  n += 1;
  return {
    id: `routine-${n}`,
    name,
    notes: null,
    scheduledWeekdays: weekdays,
    position: n,
    archivedAt: null,
    exercises: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

function target(repsMin: number | null, repsMax: number | null, setType: SetTarget['setType'] = 'working'): SetTarget {
  return { setType, repsMin, repsMax, weightKg: null, durationSeconds: null, distanceM: null };
}

function exercise(targets: SetTarget[]): RoutineExercise {
  return { id: `re-${targets.length}`, exerciseId: 'barbell-bench-press', snapshot: snapshot('barbell-bench-press'), supersetGroup: null, restSeconds: 90, notes: null, targets };
}

describe('programs', () => {
  it('are built from starter routines whose exercises are all in the catalog', () => {
    const templates = new Map(ROUTINE_TEMPLATES.map((t) => [t.id, t]));
    for (const program of PROGRAMS) {
      expect(program.days.length).toBeGreaterThan(0);
      for (const d of program.days) {
        const template = templates.get(d.templateId);
        expect(template).toBeDefined();
        for (const e of template!.exercises) expect(catalog.has(e.exerciseId)).toBe(true);
        for (const w of d.weekdays) expect(w >= 0 && w <= 6).toBe(true);
      }
      // No two routines of a program share a weekday, and routine names are unique.
      const weekdays = program.days.flatMap((d) => d.weekdays);
      expect(new Set(weekdays).size).toBe(weekdays.length);
      const names = programRoutineNames(program).map((x) => x.toLowerCase());
      expect(new Set(names).size).toBe(names.length);
    }
    expect(new Set(PROGRAMS.map((p) => p.id)).size).toBe(PROGRAMS.length);
  });

  it('counts training days, not routines', () => {
    expect(daysPerWeek([[1, 5], [3]])).toBe(3);
    expect(daysPerWeek([[1], [1]])).toBe(1);
    expect(daysPerWeek([])).toBe(0);
    expect(programDaysPerWeek(PROGRAMS.find((p) => p.id === 'upper-lower')!)).toBe(4);
    expect(programDaysPerWeek(PROGRAMS.find((p) => p.id === 'home')!)).toBe(3);
  });

  it('makes valid, scheduled drafts with every exercise and fresh ids', () => {
    let id = 0;
    const createId = () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`;
    for (const program of PROGRAMS) {
      const drafts = programDrafts(program, catalog, createId);
      expect(drafts.map((d) => d.name)).toEqual(programRoutineNames(program));
      drafts.forEach((draft, i) => {
        const template = ROUTINE_TEMPLATES.find((t) => t.id === program.days[i]!.templateId)!;
        expect(draft.exercises).toHaveLength(template.exercises.length);
        expect(draft.scheduledWeekdays).toEqual([...program.days[i]!.weekdays]);
        expect(RoutineDraftSchema.safeParse(draft).success).toBe(true);
      });
      const ids = drafts.flatMap((d) => d.exercises.map((e) => e.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('lists the equipment a program needs once each', () => {
    const home = programEquipment(PROGRAMS.find((p) => p.id === 'home')!, catalog);
    expect(new Set(home).size).toBe(home.length);
    const upperLower = programEquipment(PROGRAMS.find((p) => p.id === 'upper-lower')!, catalog);
    expect(upperLower).toContain('barbell');
  });
});

describe('current plan', () => {
  it('is null when nothing is scheduled', () => {
    expect(currentPlan([])).toBeNull();
    expect(currentPlan([routine('Upper body A', [])])).toBeNull();
    expect(currentPlan([routine('Upper body A', [1], { archivedAt: '2026-12-01T00:00:00.000Z' })])).toBeNull();
  });

  it('recognises a program from its routine names, whatever their case or spacing', () => {
    const plan = currentPlan([routine(' upper body a ', [1]), routine('Lower body A', [2]), routine('UPPER BODY B', [4]), routine('Lower body B', [5])]);
    expect(plan?.program?.id).toBe('upper-lower');
    expect(plan?.name).toBe('Upper / Lower split');
    expect(plan?.daysPerWeek).toBe(4);
    expect(plan?.level).toBe('intermediate');
  });

  it('calls any other schedule "Your weekly plan"', () => {
    const missingOne = currentPlan([routine('Upper body A', [1]), routine('Lower body A', [2]), routine('Upper body B', [4])]);
    expect(missingOne?.program).toBeNull();
    expect(missingOne?.name).toBe('Your weekly plan');
    expect(missingOne?.level).toBeNull();
    const extra = currentPlan([routine('Push', [1]), routine('Pull', [3]), routine('Legs', [5]), routine('Mobility', [0])]);
    expect(extra?.program).toBeNull();
    expect(extra?.daysPerWeek).toBe(4);
  });

  it('orders routines by the week, starting on the chosen day', () => {
    const sunday = routine('Sunday run', [0]);
    const monday = routine('Monday lift', [1]);
    const friday = routine('Friday lift', [5]);
    expect(currentPlan([friday, sunday, monday], 1)?.routines.map((r) => r.name)).toEqual(['Monday lift', 'Friday lift', 'Sunday run']);
    expect(currentPlan([friday, sunday, monday], 0)?.routines.map((r) => r.name)).toEqual(['Sunday run', 'Monday lift', 'Friday lift']);
  });
});

describe('next planned workout', () => {
  it('finds the next scheduled day after today, never today itself', () => {
    const thursday = routine('Thursday', [4]);
    const saturday = routine('Saturday', [6]);
    expect(nextPlanned([thursday, saturday], THURSDAY)).toEqual({ routine: saturday, day: day('2026-12-19') });
  });

  it('wraps to the same weekday next week when today is the only training day', () => {
    const only = routine('Only', [4]);
    expect(nextPlanned([only], THURSDAY)).toEqual({ routine: only, day: day('2026-12-24') });
  });

  it('crosses month and year ends', () => {
    const monday = routine('Monday', [1]);
    expect(nextPlanned([monday], day('2026-12-31'))?.day).toBe('2027-01-04');
  });

  it('ignores archived and unscheduled routines', () => {
    expect(nextPlanned([routine('Archived', [5], { archivedAt: '2026-12-01T00:00:00.000Z' }), routine('Loose', [])], THURSDAY)).toBeNull();
  });
});

describe('done today', () => {
  it('matches sessions by routine', () => {
    const r = routine('Upper body A', [4]);
    expect(doneToday(r, [session([], { routineId: r.id })])).toBe(true);
    expect(doneToday(r, [session([], { routineId: 'someone-else' })])).toBe(false);
    expect(doneToday(r, [])).toBe(false);
  });
});

describe('routine focus', () => {
  it('classifies rep ranges by their midpoint', () => {
    expect(focusOfReps(3, 5)).toBe('strength');
    expect(focusOfReps(5, 9)).toBe('strength');
    expect(focusOfReps(8, 12)).toBe('hypertrophy');
    expect(focusOfReps(12, 18)).toBe('endurance');
    expect(focusOfReps(20, 30)).toBe('endurance');
  });

  it('names every kind with at least a quarter of the working sets', () => {
    expect(routineFocus({ exercises: [exercise([target(4, 6), target(4, 6), target(8, 12), target(8, 12)])] })).toBe('Strength & hypertrophy');
    expect(routineFocus({ exercises: [exercise([target(8, 12), target(8, 12), target(8, 12), target(4, 6)])] })).toBe('Strength & hypertrophy');
    expect(routineFocus({ exercises: [exercise([target(8, 12), target(8, 12), target(8, 12), target(8, 12), target(4, 6)])] })).toBe('Hypertrophy');
    expect(routineFocus({ exercises: [exercise([target(4, 6), target(8, 12), target(15, 20)])] })).toBe('Strength, hypertrophy & endurance');
  });

  it('skips warm-ups and sets without rep targets, and handles one-sided ranges', () => {
    expect(routineFocus({ exercises: [exercise([target(15, 20, 'warmup'), target(5, null)])] })).toBe('Strength');
    expect(routineFocus({ exercises: [exercise([target(null, 20)])] })).toBe('Endurance');
    expect(routineFocus({ exercises: [exercise([target(null, null), target(null, null, 'warmup')])] })).toBeNull();
    expect(routineFocus({ exercises: [] })).toBeNull();
  });

  it('describes every starter routine that has rep targets', () => {
    for (const template of ROUTINE_TEMPLATES) {
      const draft = programDrafts({ id: 'x', name: 'x', description: '', level: 'beginner', days: [{ templateId: template.id, weekdays: [1] }] }, catalog, () => 'id')[0]!;
      const hasReps = draft.exercises.some((e) => e.targets.some((t) => t.repsMin !== null || t.repsMax !== null));
      expect(routineFocus(draft) === null).toBe(!hasReps);
    }
  });
});
