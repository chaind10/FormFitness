/** Read-only helpers for the workout in progress (display values and rest decisions). */
import { remainingMs, type RestTimerState } from '@/features/workouts/logic/rest-timer';
import type { SessionExercise, WorkoutSession, WorkoutSet } from '@/features/workouts/types';

export function elapsedSeconds(session: Pick<WorkoutSession, 'startedAt'>, now: number): number {
  const started = Date.parse(session.startedAt);
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((now - started) / 1000));
}

export function restRemainingSeconds(timer: RestTimerState, now: number): number {
  return Math.ceil(remainingMs(timer, now) / 1000);
}

/** Rest for an exercise: its own setting, else the person's default. */
export function restSecondsFor(exercise: Pick<SessionExercise, 'restSeconds'>, defaultRestSeconds: number): number {
  const s = exercise.restSeconds ?? defaultRestSeconds;
  return Number.isFinite(s) && s > 0 ? Math.min(3600, Math.round(s)) : 0;
}

/**
 * In a superset, rest only after the last exercise of the round. Returns the next exercise in
 * the same superset when there is one (move straight to it), otherwise null (rest now).
 */
export function nextInSuperset(session: WorkoutSession, exerciseId: string): SessionExercise | null {
  const index = session.exercises.findIndex((e) => e.id === exerciseId);
  const current = session.exercises[index];
  if (!current || current.supersetGroup === null) return null;
  for (let i = index + 1; i < session.exercises.length; i += 1) {
    const e = session.exercises[i]!;
    if (e.supersetGroup !== current.supersetGroup) break;
    if (!e.skipped && e.sets.some((s) => s.completedAt === null)) return e;
  }
  return null;
}

/** Name of the next exercise with sets left after the given one, for "Up next". */
export function nextUpLabel(session: WorkoutSession, exerciseId: string | null): string | null {
  const start = exerciseId ? session.exercises.findIndex((e) => e.id === exerciseId) : -1;
  const current = start >= 0 ? session.exercises[start] : undefined;
  if (current && !current.skipped && current.sets.some((s) => s.completedAt === null)) return current.snapshot.name;
  for (let i = start + 1; i < session.exercises.length; i += 1) {
    const e = session.exercises[i]!;
    if (!e.skipped && e.sets.some((s) => s.completedAt === null)) return e.snapshot.name;
  }
  return null;
}

export function completedSetCount(session: WorkoutSession): number {
  let n = 0;
  for (const e of session.exercises) for (const s of e.sets) if (s.completedAt !== null) n += 1;
  return n;
}

export function totalSetCount(session: WorkoutSession): number {
  let n = 0;
  for (const e of session.exercises) if (!e.skipped) n += e.sets.length;
  return n;
}

/** Superset letters for display: groups get A, B, C… in order of first appearance. */
export function supersetLetters(exercises: readonly Pick<SessionExercise, 'supersetGroup'>[]): Map<number, string> {
  const letters = new Map<number, string>();
  for (const e of exercises) {
    if (e.supersetGroup !== null && !letters.has(e.supersetGroup)) {
      letters.set(e.supersetGroup, String.fromCharCode(65 + (letters.size % 26)));
    }
  }
  return letters;
}

/** Number shown next to a set: warm-ups are "W", others count 1, 2, 3… */
export function setLabels(sets: readonly Pick<WorkoutSet, 'setType'>[]): string[] {
  let n = 0;
  return sets.map((s) => (s.setType === 'warmup' ? 'W' : String((n += 1))));
}
