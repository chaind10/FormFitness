/** Pure helpers for editing a routine before it is saved. */
import { type Exercise, type ExerciseSnapshot, toExerciseSnapshot, type TrackingType } from '@/features/exercises/types';
import type { RoutineDraft } from '@/features/workouts/repository';
import { normalizeSupersets } from '@/features/workouts/logic/supersets';
import { ROUTINE_LIMITS } from '@/features/workouts/schemas';
import type { RoutineExercise, SetTarget, SetType } from '@/features/workouts/types';
import { formatDistance, formatDuration, formatNumber, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

export type IdFactory = () => string;

function target(setType: SetType, patch: Partial<SetTarget> = {}): SetTarget {
  return { setType, repsMin: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null, ...patch };
}

/** Sensible starting targets for a newly added exercise; the person adjusts them. */
export function defaultTargetsFor(snapshot: Pick<ExerciseSnapshot, 'trackingType' | 'category'>): SetTarget[] {
  const three = (patch: Partial<SetTarget>) => [0, 1, 2].map(() => target('working', patch));
  switch (snapshot.trackingType) {
    case 'weight_reps':
      return three({ repsMin: 8, repsMax: 12 });
    case 'bodyweight_reps':
      return three({ repsMin: 8, repsMax: 15 });
    case 'weighted_bodyweight':
    case 'assisted_bodyweight':
      return three({ repsMin: 6, repsMax: 10 });
    case 'duration':
      return three({ durationSeconds: 30 });
    case 'weight_duration':
      return three({ durationSeconds: 40 });
    case 'distance_duration':
      return [target('working', { durationSeconds: 20 * 60 })];
  }
}

export function routineExerciseFrom(exercise: Exercise, createId: IdFactory): RoutineExercise {
  const snapshot = toExerciseSnapshot(exercise);
  return {
    id: createId(),
    exerciseId: exercise.id,
    snapshot,
    supersetGroup: null,
    restSeconds: null,
    notes: null,
    targets: defaultTargetsFor(snapshot),
  };
}

export function emptyRoutineDraft(): RoutineDraft {
  return { name: '', notes: null, scheduledWeekdays: [], exercises: [] };
}

/** Adds exercises, stopping at the routine limit. Returns how many were left out. */
export function addExercisesToDraft(draft: RoutineDraft, exercises: readonly Exercise[], createId: IdFactory): { draft: RoutineDraft; skipped: number } {
  const room = Math.max(0, ROUTINE_LIMITS.maxExercises - draft.exercises.length);
  const added = exercises.slice(0, room).map((e) => routineExerciseFrom(e, createId));
  return { draft: { ...draft, exercises: [...draft.exercises, ...added] }, skipped: exercises.length - added.length };
}

/** A new set target modelled on the last working one. */
export function addTarget(targets: readonly SetTarget[], snapshot: Pick<ExerciseSnapshot, 'trackingType' | 'category'>): SetTarget[] {
  if (targets.length >= ROUTINE_LIMITS.maxTargets) return targets.slice();
  const model = [...targets].reverse().find((t) => t.setType !== 'warmup') ?? defaultTargetsFor(snapshot)[0]!;
  return [...targets, { ...model, setType: model.setType === 'drop' ? 'working' : model.setType }];
}

function repsText(t: SetTarget): string | null {
  if (t.repsMin !== null && t.repsMax !== null && t.repsMin !== t.repsMax) return `${t.repsMin}–${t.repsMax}`;
  const r = t.repsMin ?? t.repsMax;
  return r === null ? null : String(r);
}

/** One line describing a single target, e.g. "60 kg × 8–12", "0:30", "5 km". */
export function describeTarget(t: SetTarget, tracking: TrackingType, system: UnitSystem): string {
  const unit = weightUnitLabel(system);
  const load = t.weightKg !== null ? formatNumber(weightFromKg(t.weightKg, system), 1) : null;
  const reps = repsText(t);
  switch (tracking) {
    case 'weight_reps':
      return [load ? `${load} ${unit}` : null, reps ? `${reps} reps` : null].filter(Boolean).join(' × ') || 'Open';
    case 'bodyweight_reps':
      return reps ? `${reps} reps` : 'Open';
    case 'weighted_bodyweight':
      return [load ? `+${load} ${unit}` : null, reps ? `${reps} reps` : null].filter(Boolean).join(' × ') || 'Open';
    case 'assisted_bodyweight':
      return [load ? `−${load} ${unit}` : null, reps ? `${reps} reps` : null].filter(Boolean).join(' × ') || 'Open';
    case 'duration':
      return t.durationSeconds ? formatDuration(t.durationSeconds) : 'Open';
    case 'weight_duration':
      return [load ? `${load} ${unit}` : null, t.durationSeconds ? formatDuration(t.durationSeconds) : null].filter(Boolean).join(' · ') || 'Open';
    case 'distance_duration':
      return [t.distanceM ? formatDistance(t.distanceM, system) : null, t.durationSeconds ? formatDuration(t.durationSeconds) : null].filter(Boolean).join(' · ') || 'Open';
  }
}

/** Compact summary of all targets, e.g. "3 × 8–12 reps" or "2 warm-up + 3 sets". */
export function targetSummary(targets: readonly SetTarget[], tracking: TrackingType, system: UnitSystem): string {
  if (targets.length === 0) return 'No sets yet';
  const warmups = targets.filter((t) => t.setType === 'warmup').length;
  const working = targets.filter((t) => t.setType !== 'warmup');
  const prefix = warmups > 0 ? `${warmups} warm-up${warmups === 1 ? '' : 's'} + ` : '';
  if (working.length === 0) return `${warmups} warm-up${warmups === 1 ? '' : 's'}`;
  const texts = working.map((t) => describeTarget(t, tracking, system));
  const same = texts.every((t) => t === texts[0]);
  if (same) return `${prefix}${working.length} × ${texts[0]}`;
  return `${prefix}${working.length} ${working.length === 1 ? 'set' : 'sets'}`;
}

/** True when two drafts would save the same routine (used for the unsaved-changes guard). */
export function sameDraft(a: RoutineDraft, b: RoutineDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A routine that repeats a finished workout: same exercises, sets and the loads used. */
export function routineDraftFromSession(
  session: { name: string; exercises: readonly { exerciseId: string; snapshot: ExerciseSnapshot; supersetGroup: number | null; restSeconds: number | null; notes: string | null; skipped: boolean; sets: readonly { setType: SetType; weightKg: number | null; reps: number | null; durationSeconds: number | null; distanceM: number | null; completedAt: string | null }[] }[] },
  createId: IdFactory,
): RoutineDraft {
  const exercises: RoutineExercise[] = session.exercises
    .filter((e) => !e.skipped && e.sets.some((s) => s.completedAt !== null))
    .slice(0, ROUTINE_LIMITS.maxExercises)
    .map((e) => ({
      id: createId(),
      exerciseId: e.exerciseId,
      snapshot: e.snapshot,
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      notes: e.notes,
      targets: e.sets
        .filter((s) => s.completedAt !== null)
        .slice(0, ROUTINE_LIMITS.maxTargets)
        .map((s) => target(s.setType, { repsMin: s.reps, repsMax: s.reps, weightKg: s.weightKg, durationSeconds: s.durationSeconds, distanceM: s.distanceM })),
    }));
  return { name: session.name.slice(0, ROUTINE_LIMITS.maxName), notes: null, scheduledWeekdays: [], exercises: normalizeSupersets(exercises) };
}
