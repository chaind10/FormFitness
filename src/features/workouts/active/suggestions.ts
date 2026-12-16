/**
 * What to pre-suggest for a set that hasn't been filled in: the matching set from last time,
 * otherwise an exact target from the routine. Suggestions appear as placeholders and are only
 * written into the set when the person ticks it off without typing anything.
 */
import type { ProgressionSuggestion } from '@/features/workouts/logic/performance';
import { completeSet, updateSet } from '@/features/workouts/logic/session';
import type { SessionExercise, SetTarget, WorkoutSession, WorkoutSet } from '@/features/workouts/types';

export interface SetSuggestion {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  /** "8–12" when the target is a range; shown instead of a single number. */
  repsHint: string | null;
  source: 'previous' | 'target' | null;
}

const EMPTY: SetSuggestion = { weightKg: null, reps: null, durationSeconds: null, distanceM: null, repsHint: null, source: null };

function isWarmup(s: Pick<WorkoutSet, 'setType'>): boolean {
  return s.setType === 'warmup';
}

function fromTarget(t: SetTarget | undefined): SetSuggestion {
  if (!t) return EMPTY;
  const exact = t.repsMin !== null && t.repsMax !== null ? (t.repsMin === t.repsMax ? t.repsMin : null) : (t.repsMin ?? t.repsMax);
  const hint = t.repsMin !== null && t.repsMax !== null && t.repsMin !== t.repsMax ? `${t.repsMin}–${t.repsMax}` : null;
  return {
    weightKg: t.weightKg,
    reps: exact,
    durationSeconds: t.durationSeconds,
    distanceM: t.distanceM,
    repsHint: hint,
    source: t.weightKg !== null || exact !== null || t.durationSeconds !== null || t.distanceM !== null || hint ? 'target' : null,
  };
}

export function suggestionFor(exercise: SessionExercise, setIndex: number, previous: SessionExercise | null): SetSuggestion {
  const set = exercise.sets[setIndex];
  if (!set) return EMPTY;
  const target = fromTarget(exercise.targets[setIndex]);
  const done = previous ? previous.sets.filter((s) => s.completedAt !== null) : [];
  if (done.length > 0) {
    // Match warm-ups with warm-ups and work sets with work sets, by their order.
    const order = exercise.sets.slice(0, setIndex).filter((s) => isWarmup(s) === isWarmup(set)).length;
    const pool = done.filter((s) => isWarmup(s) === isWarmup(set));
    const match = pool[order] ?? pool[pool.length - 1];
    if (match) {
      return {
        weightKg: match.weightKg,
        reps: match.reps,
        durationSeconds: match.durationSeconds,
        distanceM: match.distanceM,
        repsHint: target.repsHint,
        source: 'previous',
      };
    }
  }
  return target;
}

function isEmpty(set: WorkoutSet): boolean {
  return set.weightKg === null && set.reps === null && set.durationSeconds === null && set.distanceM === null;
}

/**
 * Completes a set. An untouched set takes the suggested values first, so "tick to repeat last
 * time" works; a set with any typed value is completed exactly as entered.
 */
export function completeWithSuggestion(
  session: WorkoutSession,
  exerciseId: string,
  setId: string,
  suggestion: SetSuggestion,
  nowIso: string,
): WorkoutSession {
  const exercise = session.exercises.find((e) => e.id === exerciseId);
  const set = exercise?.sets.find((s) => s.id === setId);
  let next = session;
  if (set && isEmpty(set) && suggestion.source !== null) {
    next = updateSet(
      session,
      exerciseId,
      setId,
      { weightKg: suggestion.weightKg, reps: suggestion.reps, durationSeconds: suggestion.durationSeconds, distanceM: suggestion.distanceM },
      nowIso,
    );
  }
  return completeSet(next, exerciseId, setId, nowIso);
}

/** Fills the pending, empty working sets of an exercise with a progression suggestion. */
export function applyProgression(session: WorkoutSession, exerciseId: string, suggestion: ProgressionSuggestion, nowIso: string): WorkoutSession {
  const exercise = session.exercises.find((e) => e.id === exerciseId);
  if (!exercise) return session;
  let next = session;
  for (const set of exercise.sets) {
    if (set.completedAt !== null || set.setType === 'warmup' || !isEmpty(set)) continue;
    next = updateSet(next, exerciseId, set.id, { weightKg: suggestion.weightKg, reps: suggestion.reps }, nowIso);
  }
  return next;
}
