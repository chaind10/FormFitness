/**
 * Programs: ready-made weekly plans built from the starter routines. Choosing one adds (or reuses)
 * its routines and schedules them on set weekdays; after that they are ordinary routines the
 * person can edit, move or unschedule. The current program is read back from the schedule itself,
 * so it needs no extra storage and stays the same on every device.
 */
import type { Exercise } from '@/features/exercises/types';
import type { ExperienceLevel } from '@/features/profile/types';
import type { RoutineDraft } from '@/features/workouts/repository';
import { ROUTINE_TEMPLATES, templateEquipment, templateToDraft, type RoutineTemplate } from '@/features/workouts/templates';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { addDays, weekdayOf, type DayKey, type Weekday } from '@/utils/dates';

/** Level names as the program cards show them. */
export const LEVEL_LABELS: Record<ExperienceLevel, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };

export interface ProgramDay {
  templateId: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekdays: readonly Weekday[];
}

export interface Program {
  id: string;
  name: string;
  description: string;
  level: ExperienceLevel;
  days: readonly ProgramDay[];
}

export const PROGRAMS: readonly Program[] = [
  {
    id: 'full-body',
    name: 'Full body',
    description: 'Two full-body workouts on alternating days. A simple, complete start.',
    level: 'beginner',
    days: [
      { templateId: 'full-body-a', weekdays: [1, 5] },
      { templateId: 'full-body-b', weekdays: [3] },
    ],
  },
  {
    id: 'upper-lower',
    name: 'Upper / Lower split',
    description: 'Upper and lower body on alternating days, with two versions of each.',
    level: 'intermediate',
    days: [
      { templateId: 'upper', weekdays: [1] },
      { templateId: 'lower', weekdays: [2] },
      { templateId: 'upper-b', weekdays: [4] },
      { templateId: 'lower-b', weekdays: [5] },
    ],
  },
  {
    id: 'push-pull-legs',
    name: 'Push / Pull / Legs',
    description: 'A day each for pushing, pulling and legs.',
    level: 'intermediate',
    days: [
      { templateId: 'push', weekdays: [1] },
      { templateId: 'pull', weekdays: [3] },
      { templateId: 'legs', weekdays: [5] },
    ],
  },
  {
    id: 'home',
    name: 'Bodyweight at home',
    description: 'One equipment-free workout, three times a week.',
    level: 'beginner',
    days: [{ templateId: 'home-bodyweight', weekdays: [1, 3, 5] }],
  },
];

const TEMPLATES = new Map(ROUTINE_TEMPLATES.map((t) => [t.id, t]));

function templateOf(day: ProgramDay): RoutineTemplate {
  const template = TEMPLATES.get(day.templateId);
  if (!template) throw new Error(`Unknown routine template "${day.templateId}"`);
  return template;
}

/** Training days a week: every weekday that has something scheduled. */
export function daysPerWeek(weekdayLists: readonly (readonly Weekday[])[]): number {
  return new Set(weekdayLists.flat()).size;
}

export function programDaysPerWeek(program: Program): number {
  return daysPerWeek(program.days.map((d) => d.weekdays));
}

/** The routines a program schedules, named after its starter routines. */
export function programRoutineNames(program: Program): string[] {
  return program.days.map((d) => templateOf(d).name);
}

/** Equipment a program needs, across all its routines. */
export function programEquipment(program: Program, catalog: ReadonlyMap<string, Exercise>) {
  return [...new Set(program.days.flatMap((d) => templateEquipment(templateOf(d), catalog)))];
}

/** One draft per routine of the program, already scheduled on its weekdays. */
export function programDrafts(program: Program, catalog: ReadonlyMap<string, Exercise>, createId: () => string): RoutineDraft[] {
  return program.days.map((day) => ({ ...templateToDraft(templateOf(day), catalog, createId), scheduledWeekdays: [...day.weekdays] }));
}

export interface CurrentPlan {
  /** The program whose routines make up the schedule, if the schedule is exactly one. */
  program: Program | null;
  name: string;
  daysPerWeek: number;
  level: ExperienceLevel | null;
  /** Scheduled routines, in the order of the week starting on `weekStartsOn`. */
  routines: Routine[];
}

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * The plan the person is following, read from their scheduled routines. A schedule made of exactly
 * a program's routines carries that program's name; any other schedule is "Your weekly plan".
 */
export function currentPlan(routines: readonly Routine[], weekStartsOn: Weekday = 1): CurrentPlan | null {
  const scheduled = routines.filter((r) => !r.archivedAt && r.scheduledWeekdays.length > 0);
  if (scheduled.length === 0) return null;
  const names = new Set(scheduled.map((r) => nameKey(r.name)));
  const program =
    PROGRAMS.find((p) => {
      const own = programRoutineNames(p).map(nameKey);
      return own.length === names.size && own.every((n) => names.has(n));
    }) ?? null;
  const order = (d: Weekday) => (d - weekStartsOn + 7) % 7;
  const first = (r: Routine) => Math.min(...r.scheduledWeekdays.map(order));
  return {
    program,
    name: program?.name ?? 'Your weekly plan',
    daysPerWeek: daysPerWeek(scheduled.map((r) => r.scheduledWeekdays)),
    level: program?.level ?? null,
    routines: [...scheduled].sort((a, b) => first(a) - first(b) || a.position - b.position),
  };
}

/**
 * The next scheduled routine after today, within the coming week (today's own routine is
 * `routineForToday`). Null when nothing is scheduled.
 */
export function nextPlanned(routines: readonly Routine[], today: DayKey): { routine: Routine; day: DayKey } | null {
  const active = routines.filter((r) => !r.archivedAt && r.scheduledWeekdays.length > 0);
  for (let offset = 1; offset <= 7; offset += 1) {
    const day = addDays(today, offset);
    const weekday = weekdayOf(day);
    const routine = active.find((r) => r.scheduledWeekdays.includes(weekday));
    if (routine) return { routine, day };
  }
  return null;
}

/** Whether a routine from today's schedule has already been done today. */
export function doneToday(routine: Routine, sessionsToday: readonly WorkoutSession[]): boolean {
  return sessionsToday.some((s) => s.routineId === routine.id);
}

export type RoutineFocus = 'strength' | 'hypertrophy' | 'endurance';

const FOCUS_WORDS: Record<RoutineFocus, string> = { strength: 'strength', hypertrophy: 'hypertrophy', endurance: 'endurance' };

/** Which kind of training a rep range mostly is, from its midpoint. */
export function focusOfReps(low: number, high: number): RoutineFocus {
  const mid = (low + high) / 2;
  return mid <= 7 ? 'strength' : mid >= 15 ? 'endurance' : 'hypertrophy';
}

/**
 * What a routine trains for, from its rep targets: low reps are strength, moderate reps
 * hypertrophy, high reps muscular endurance. Every kind that makes up at least a quarter of the
 * working sets is named ("Strength & hypertrophy"). Null when there are no rep targets (cardio,
 * timed holds).
 */
export function routineFocus(routine: Pick<Routine, 'exercises'>): string | null {
  const counts: Record<RoutineFocus, number> = { strength: 0, hypertrophy: 0, endurance: 0 };
  let total = 0;
  for (const exercise of routine.exercises) {
    for (const target of exercise.targets) {
      if (target.setType === 'warmup') continue;
      const low = target.repsMin ?? target.repsMax;
      const high = target.repsMax ?? target.repsMin;
      if (low === null || high === null || !Number.isFinite(low) || !Number.isFinite(high)) continue;
      counts[focusOfReps(low, high)] += 1;
      total += 1;
    }
  }
  if (total === 0) return null;
  const words = (['strength', 'hypertrophy', 'endurance'] as const).filter((k) => counts[k] / total >= 0.25).map((k) => FOCUS_WORDS[k]);
  if (words.length === 0) return null;
  const text = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} & ${words[words.length - 1]!}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
