/**
 * Pure, immutable operations on an active workout session. The Zustand store wraps these so every
 * state transition is unit-testable and persisted exactly as computed.
 */

import type { ExerciseSnapshot, TrackingType } from '@/features/exercises/types';
import { moveGrouped, removeGrouped, toggleLinkWithNext } from '@/features/workouts/logic/supersets';
import { validateSetValues } from '@/features/workouts/schemas';
import {
  emptySet,
  type Routine,
  type SessionExercise,
  type SetTarget,
  type SetType,
  type WorkoutSession,
  type WorkoutSet,
} from '@/features/workouts/types';

export type IdFactory = () => string;

export const DEFAULT_SET_COUNT = 3;
export const MAX_SETS_PER_EXERCISE = 30;
export const MAX_EXERCISES_PER_SESSION = 50;

export class SessionError extends Error {
  constructor(
    message: string,
    readonly code: 'not_found' | 'invalid' | 'limit' | 'empty' | 'not_active',
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

function assertActive(session: WorkoutSession): void {
  if (session.status !== 'active') throw new SessionError('This workout has already ended.', 'not_active');
}

function touch(session: WorkoutSession, nowIso: string): WorkoutSession {
  return { ...session, updatedAt: nowIso };
}

function exerciseIndex(session: WorkoutSession, sessionExerciseId: string): number {
  const index = session.exercises.findIndex((e) => e.id === sessionExerciseId);
  if (index === -1) throw new SessionError('Exercise not found in this workout.', 'not_found');
  return index;
}

function replaceExercise(session: WorkoutSession, index: number, next: SessionExercise): WorkoutSession {
  const exercises = session.exercises.slice();
  exercises[index] = next;
  return { ...session, exercises };
}

export function createEmptySession(params: {
  id: string;
  name: string;
  nowIso: string;
  bodyweightKg: number | null;
}): WorkoutSession {
  return {
    id: params.id,
    routineId: null,
    name: params.name.trim() || 'Workout',
    startedAt: params.nowIso,
    endedAt: null,
    status: 'active',
    notes: null,
    rating: null,
    bodyweightKg: params.bodyweightKg,
    exercises: [],
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

/** Copies a routine into a new session. The routine is snapshotted, never referenced. */
export function createSessionFromRoutine(
  routine: Routine,
  params: { id: string; nowIso: string; createId: IdFactory; bodyweightKg: number | null },
): WorkoutSession {
  const session = createEmptySession({ id: params.id, name: routine.name, nowIso: params.nowIso, bodyweightKg: params.bodyweightKg });
  return {
    ...session,
    routineId: routine.id,
    exercises: routine.exercises.slice(0, MAX_EXERCISES_PER_SESSION).map((re) => ({
      id: params.createId(),
      exerciseId: re.exerciseId,
      snapshot: { ...re.snapshot, primaryMuscles: [...re.snapshot.primaryMuscles], secondaryMuscles: [...re.snapshot.secondaryMuscles] },
      supersetGroup: re.supersetGroup,
      restSeconds: re.restSeconds,
      notes: re.notes,
      skipped: false,
      substitutedFromExerciseId: null,
      targets: re.targets.map((t) => ({ ...t })),
      sets: (re.targets.length > 0 ? re.targets : [defaultTarget()]).slice(0, MAX_SETS_PER_EXERCISE).map((t) => emptySet(params.createId(), t.setType)),
    })),
  };
}

export function defaultTarget(setType: SetType = 'working'): SetTarget {
  return { setType, repsMin: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null };
}

export function addExercise(
  session: WorkoutSession,
  snapshot: ExerciseSnapshot,
  params: { nowIso: string; createId: IdFactory; setCount?: number; restSeconds?: number | null },
): WorkoutSession {
  assertActive(session);
  if (session.exercises.length >= MAX_EXERCISES_PER_SESSION) {
    throw new SessionError(`A workout can have up to ${MAX_EXERCISES_PER_SESSION} exercises.`, 'limit');
  }
  const count = Math.min(MAX_SETS_PER_EXERCISE, Math.max(1, params.setCount ?? (snapshot.category === 'cardio' ? 1 : DEFAULT_SET_COUNT)));
  const entry: SessionExercise = {
    id: params.createId(),
    exerciseId: snapshot.id,
    snapshot,
    supersetGroup: null,
    restSeconds: params.restSeconds ?? null,
    notes: null,
    skipped: false,
    substitutedFromExerciseId: null,
    targets: [],
    sets: Array.from({ length: count }, () => emptySet(params.createId())),
  };
  return touch({ ...session, exercises: [...session.exercises, entry] }, params.nowIso);
}

export function removeExercise(session: WorkoutSession, sessionExerciseId: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  return touch({ ...session, exercises: removeGrouped(session.exercises, index) }, nowIso);
}

export function moveExercise(session: WorkoutSession, from: number, to: number, nowIso: string): WorkoutSession {
  assertActive(session);
  const n = session.exercises.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= n || to < 0 || to >= n) {
    throw new SessionError('Invalid position.', 'invalid');
  }
  if (from === to) return session;
  return touch({ ...session, exercises: moveGrouped(session.exercises, from, to) }, nowIso);
}

/** Replaces an exercise with another, keeping the planned set structure but clearing values. */
export function substituteExercise(
  session: WorkoutSession,
  sessionExerciseId: string,
  replacement: ExerciseSnapshot,
  params: { nowIso: string; createId: IdFactory },
): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const current = session.exercises[index]!;
  if (current.sets.some((s) => s.completedAt !== null)) {
    throw new SessionError('Exercises with completed sets cannot be substituted. Add a new exercise instead.', 'invalid');
  }
  return touch(
    replaceExercise(session, index, {
      ...current,
      exerciseId: replacement.id,
      snapshot: replacement,
      substitutedFromExerciseId: current.substitutedFromExerciseId ?? current.exerciseId,
      sets: current.sets.map((s) => emptySet(params.createId(), s.setType)),
    }),
    params.nowIso,
  );
}

export function setExerciseSkipped(session: WorkoutSession, sessionExerciseId: string, skipped: boolean, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  return touch(replaceExercise(session, index, { ...session.exercises[index]!, skipped }), nowIso);
}

export const MAX_SESSION_NAME = 80;

export function renameSession(session: WorkoutSession, name: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_SESSION_NAME);
  if (!clean) throw new SessionError('Give your workout a name.', 'invalid');
  return clean === session.name ? session : touch({ ...session, name: clean }, nowIso);
}

/** Rest after each set of an exercise; null uses the person's default. */
export function setExerciseRest(session: WorkoutSession, sessionExerciseId: string, seconds: number | null, nowIso: string): WorkoutSession {
  assertActive(session);
  if (seconds !== null && (!Number.isInteger(seconds) || seconds < 0 || seconds > 3600)) {
    throw new SessionError('Rest must be between 0 seconds and 60 minutes.', 'invalid');
  }
  const index = exerciseIndex(session, sessionExerciseId);
  return touch(replaceExercise(session, index, { ...session.exercises[index]!, restSeconds: seconds }), nowIso);
}

export function updateExerciseNotes(session: WorkoutSession, sessionExerciseId: string, notes: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const trimmed = notes.slice(0, 1000);
  return touch(replaceExercise(session, index, { ...session.exercises[index]!, notes: trimmed.trim() ? trimmed : null }), nowIso);
}

/** Links an exercise with the next one in a superset, or unlinks it when already linked. */
export function toggleSupersetWithNext(session: WorkoutSession, sessionExerciseId: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercises = toggleLinkWithNext(session.exercises, index);
  if (!exercises) throw new SessionError('Add another exercise below to create a superset.', 'invalid');
  return touch({ ...session, exercises }, nowIso);
}

export function addSet(
  session: WorkoutSession,
  sessionExerciseId: string,
  params: { nowIso: string; createId: IdFactory; setType?: SetType },
): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  if (exercise.sets.length >= MAX_SETS_PER_EXERCISE) {
    throw new SessionError(`An exercise can have up to ${MAX_SETS_PER_EXERCISE} sets.`, 'limit');
  }
  const last = exercise.sets[exercise.sets.length - 1];
  const set = emptySet(params.createId(), params.setType ?? (last && last.setType !== 'warmup' ? last.setType : 'working'));
  return touch(replaceExercise(session, index, { ...exercise, skipped: false, sets: [...exercise.sets, set] }), params.nowIso);
}

export function removeSet(session: WorkoutSession, sessionExerciseId: string, setId: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  if (!exercise.sets.some((s) => s.id === setId)) throw new SessionError('Set not found.', 'not_found');
  return touch(replaceExercise(session, index, { ...exercise, sets: exercise.sets.filter((s) => s.id !== setId) }), nowIso);
}

export type SetPatch = Partial<Omit<WorkoutSet, 'id' | 'completedAt'>>;

/** Applies a validated patch. Invalid values throw, so bad input never reaches storage. */
export function updateSet(
  session: WorkoutSession,
  sessionExerciseId: string,
  setId: string,
  patch: SetPatch,
  nowIso: string,
): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  const setIndex = exercise.sets.findIndex((s) => s.id === setId);
  if (setIndex === -1) throw new SessionError('Set not found.', 'not_found');
  const merged: WorkoutSet = { ...exercise.sets[setIndex]!, ...patch };
  const problem = validateSetValues(merged);
  if (problem) throw new SessionError(problem, 'invalid');
  const sets = exercise.sets.slice();
  sets[setIndex] = merged;
  return touch(replaceExercise(session, index, { ...exercise, sets }), nowIso);
}

/** Returns why a set cannot be completed yet, or null when it can. */
export function completionProblem(set: WorkoutSet, trackingType: TrackingType): string | null {
  const reps = set.reps ?? 0;
  const duration = set.durationSeconds ?? 0;
  const distance = set.distanceM ?? 0;
  switch (trackingType) {
    case 'weight_reps':
      if (set.weightKg === null) return 'Enter the weight for this set.';
      return reps >= 1 ? null : 'Enter how many reps you did.';
    case 'bodyweight_reps':
    case 'weighted_bodyweight':
    case 'assisted_bodyweight':
      return reps >= 1 ? null : 'Enter how many reps you did.';
    case 'duration':
    case 'weight_duration':
      return duration >= 1 ? null : 'Enter how long you held it.';
    case 'distance_duration':
      return duration >= 1 || distance > 0 ? null : 'Enter a time or distance.';
  }
}

export function completeSet(
  session: WorkoutSession,
  sessionExerciseId: string,
  setId: string,
  nowIso: string,
): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  const setIndex = exercise.sets.findIndex((s) => s.id === setId);
  if (setIndex === -1) throw new SessionError('Set not found.', 'not_found');
  const set = exercise.sets[setIndex]!;
  const problem = completionProblem(set, exercise.snapshot.trackingType) ?? validateSetValues(set);
  if (problem) throw new SessionError(problem, 'invalid');
  const sets = exercise.sets.slice();
  sets[setIndex] = { ...set, completedAt: nowIso };
  return touch(replaceExercise(session, index, { ...exercise, skipped: false, sets }), nowIso);
}

export function uncompleteSet(session: WorkoutSession, sessionExerciseId: string, setId: string, nowIso: string): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  const sets = exercise.sets.map((s) => (s.id === setId ? { ...s, completedAt: null } : s));
  return touch(replaceExercise(session, index, { ...exercise, sets }), nowIso);
}

function hasValues(set: WorkoutSet): boolean {
  return set.weightKg !== null || set.reps !== null || set.durationSeconds !== null || set.distanceM !== null;
}

/**
 * Fills pending, empty sets with values from the previous performance (the user can still edit
 * them). Completed or already-edited sets are never overwritten.
 */
export function copyPreviousPerformance(
  session: WorkoutSession,
  sessionExerciseId: string,
  previousSets: readonly WorkoutSet[],
  nowIso: string,
): WorkoutSession {
  assertActive(session);
  const index = exerciseIndex(session, sessionExerciseId);
  const exercise = session.exercises[index]!;
  const source = previousSets.filter((s) => s.completedAt !== null);
  if (source.length === 0) return session;
  const sets = exercise.sets.map((set, i) => {
    if (set.completedAt !== null || hasValues(set)) return set;
    const prev = source[Math.min(i, source.length - 1)]!;
    return {
      ...set,
      weightKg: prev.weightKg,
      reps: prev.reps,
      durationSeconds: prev.durationSeconds,
      distanceM: prev.distanceM,
    };
  });
  return touch(replaceExercise(session, index, { ...exercise, sets }), nowIso);
}

export interface PendingSummary {
  pendingWithValues: number;
  pendingEmpty: number;
  completed: number;
}

export function pendingSets(session: WorkoutSession): PendingSummary {
  let pendingWithValues = 0;
  let pendingEmpty = 0;
  let completed = 0;
  for (const exercise of session.exercises) {
    if (exercise.skipped) continue;
    for (const set of exercise.sets) {
      if (set.completedAt !== null) completed += 1;
      else if (hasValues(set) && completionProblem(set, exercise.snapshot.trackingType) === null) pendingWithValues += 1;
      else pendingEmpty += 1;
    }
  }
  return { pendingWithValues, pendingEmpty, completed };
}

/**
 * Ends the workout. Pending sets are either discarded or, when they already hold valid values,
 * completed (`complete_valid`). Exercises left with no completed sets are marked skipped.
 */
export function finishSession(
  session: WorkoutSession,
  params: { nowIso: string; pendingMode: 'discard' | 'complete_valid'; notes?: string | null; rating?: number | null },
): WorkoutSession {
  assertActive(session);
  const exercises = session.exercises.map((exercise) => {
    const sets = exercise.sets
      .map((set) => {
        if (set.completedAt !== null) return set;
        if (
          params.pendingMode === 'complete_valid' &&
          !exercise.skipped &&
          hasValues(set) &&
          completionProblem(set, exercise.snapshot.trackingType) === null &&
          validateSetValues(set) === null
        ) {
          return { ...set, completedAt: params.nowIso };
        }
        return null;
      })
      .filter((s): s is WorkoutSet => s !== null);
    return { ...exercise, sets: exercise.skipped ? [] : sets, skipped: exercise.skipped || sets.length === 0 };
  });

  if (!exercises.some((e) => !e.skipped && e.sets.length > 0)) {
    throw new SessionError('Complete at least one set to save this workout, or discard it.', 'empty');
  }

  const startedMs = Date.parse(session.startedAt);
  const endedMs = Date.parse(params.nowIso);
  const endedAt = Number.isFinite(startedMs) && Number.isFinite(endedMs) && endedMs < startedMs ? session.startedAt : params.nowIso;
  const rating = params.rating ?? session.rating;
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new SessionError('Rating must be between 1 and 5.', 'invalid');
  }
  const notes = params.notes === undefined ? session.notes : params.notes?.trim().slice(0, 2000) || null;

  return { ...session, exercises, status: 'completed', endedAt, rating, notes, updatedAt: params.nowIso };
}

export function discardSession(session: WorkoutSession, nowIso: string): WorkoutSession {
  return { ...session, status: 'discarded', endedAt: nowIso, updatedAt: nowIso };
}

/** Index of the first exercise that still has pending sets, or the last exercise. */
export function nextExerciseIndex(session: WorkoutSession, fromIndex = 0): number {
  const n = session.exercises.length;
  if (n === 0) return 0;
  for (let offset = 0; offset < n; offset += 1) {
    const i = (fromIndex + offset) % n;
    const e = session.exercises[i]!;
    if (!e.skipped && e.sets.some((s) => s.completedAt === null)) return i;
  }
  return Math.min(fromIndex, n - 1);
}
