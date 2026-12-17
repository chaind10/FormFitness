/**
 * Strength and volume calculations.
 *
 * Definitions used consistently across FORM:
 * - A *working set* is any completed set that is not a warm-up.
 * - *Volume* is the sum of load × reps for working sets of load-based exercises (including drop-set
 *   segments). Body-weight-only, timed and cardio sets contribute 0 volume — they are reported as
 *   reps, time or distance instead, so numbers are never inflated with guesses.
 * - *Estimated one-rep max* uses the Epley formula and is only computed for 1–12 reps, where it
 *   is reasonably reliable.
 */

import { MUSCLE_GROUP_OF, type Muscle, type MuscleGroup, type TrackingType } from '@/features/exercises/types';
import type { SessionExercise, WorkoutSet, WorkoutSession } from '@/features/workouts/types';

export const MAX_E1RM_REPS = 12;

export function isWorkingSet(set: WorkoutSet): boolean {
  return set.completedAt !== null && set.setType !== 'warmup';
}

export function estimateOneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || reps === null || !Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0 || reps < 1 || reps > MAX_E1RM_REPS || !Number.isInteger(reps)) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/** Whether load × reps is meaningful for this tracking type. */
export function hasLoadVolume(trackingType: TrackingType): boolean {
  return trackingType === 'weight_reps' || trackingType === 'weighted_bodyweight';
}

export function setVolumeKg(set: WorkoutSet, trackingType: TrackingType): number {
  if (!isWorkingSet(set) || !hasLoadVolume(trackingType)) return 0;
  let volume = 0;
  if (set.weightKg !== null && set.reps !== null && set.weightKg > 0 && set.reps > 0) volume += set.weightKg * set.reps;
  for (const seg of set.dropSegments) {
    if (seg.weightKg !== null && seg.reps !== null && seg.weightKg > 0 && seg.reps > 0) volume += seg.weightKg * seg.reps;
  }
  return volume;
}

export function setTotalReps(set: WorkoutSet): number {
  let reps = set.reps !== null && set.reps > 0 ? set.reps : 0;
  for (const seg of set.dropSegments) reps += seg.reps !== null && seg.reps > 0 ? seg.reps : 0;
  return reps;
}

export interface SessionSummary {
  durationSeconds: number;
  exercisesCompleted: number;
  completedSets: number;
  workingSets: number;
  totalReps: number;
  volumeKg: number;
  cardioDistanceM: number;
  cardioDurationSeconds: number;
  /** Working sets per muscle: 1 for each primary muscle, 0.5 for each secondary muscle. */
  muscleSets: Partial<Record<Muscle, number>>;
  /**
   * Working sets per muscle group. Each set counts once per group: 1 when it trains a primary
   * muscle in the group, otherwise 0.5 for a secondary one. (Adding up `muscleSets` instead would
   * count one squat set three times for the legs.)
   */
  groupSets: Record<MuscleGroup, number>;
}

export function emptyGroupSets(): Record<MuscleGroup, number> {
  return { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
}

/** What one working set adds to each muscle group (see `SessionSummary.groupSets`). */
export function setGroupShares(primary: readonly Muscle[], secondary: readonly Muscle[]): Partial<Record<MuscleGroup, number>> {
  const shares: Partial<Record<MuscleGroup, number>> = {};
  for (const m of secondary) shares[MUSCLE_GROUP_OF[m]] = 0.5;
  for (const m of primary) shares[MUSCLE_GROUP_OF[m]] = 1;
  return shares;
}

export function summarizeExercise(exercise: SessionExercise): {
  completedSets: number;
  workingSets: number;
  reps: number;
  volumeKg: number;
} {
  let completedSets = 0;
  let workingSets = 0;
  let reps = 0;
  let volumeKg = 0;
  if (exercise.skipped) return { completedSets, workingSets, reps, volumeKg };
  for (const set of exercise.sets) {
    if (set.completedAt === null) continue;
    completedSets += 1;
    if (set.setType === 'warmup') continue;
    workingSets += 1;
    reps += setTotalReps(set);
    volumeKg += setVolumeKg(set, exercise.snapshot.trackingType);
  }
  return { completedSets, workingSets, reps, volumeKg };
}

export function summarizeSession(session: WorkoutSession, now: Date = new Date()): SessionSummary {
  const start = Date.parse(session.startedAt);
  const end = session.endedAt ? Date.parse(session.endedAt) : now.getTime();
  const durationSeconds = Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.round((end - start) / 1000)) : 0;

  const summary: SessionSummary = {
    durationSeconds,
    exercisesCompleted: 0,
    completedSets: 0,
    workingSets: 0,
    totalReps: 0,
    volumeKg: 0,
    cardioDistanceM: 0,
    cardioDurationSeconds: 0,
    muscleSets: {},
    groupSets: emptyGroupSets(),
  };

  for (const exercise of session.exercises) {
    const s = summarizeExercise(exercise);
    if (s.completedSets > 0) summary.exercisesCompleted += 1;
    summary.completedSets += s.completedSets;
    summary.workingSets += s.workingSets;
    summary.volumeKg += s.volumeKg;

    const isCardio = exercise.snapshot.category === 'cardio';
    const reportsReps = !isCardio && exercise.snapshot.trackingType !== 'duration' && exercise.snapshot.trackingType !== 'weight_duration';
    if (reportsReps) summary.totalReps += s.reps;

    if (exercise.skipped) continue;
    const shares = Object.entries(setGroupShares(exercise.snapshot.primaryMuscles, exercise.snapshot.secondaryMuscles)) as [MuscleGroup, number][];
    for (const set of exercise.sets) {
      if (!isWorkingSet(set)) continue;
      if (isCardio) {
        summary.cardioDistanceM += set.distanceM ?? 0;
        summary.cardioDurationSeconds += set.durationSeconds ?? 0;
        continue;
      }
      for (const m of exercise.snapshot.primaryMuscles) summary.muscleSets[m] = (summary.muscleSets[m] ?? 0) + 1;
      for (const m of exercise.snapshot.secondaryMuscles) summary.muscleSets[m] = (summary.muscleSets[m] ?? 0) + 0.5;
      for (const [group, share] of shares) summary.groupSets[group] += share;
    }
  }
  summary.volumeKg = Math.round(summary.volumeKg * 10) / 10;
  return summary;
}

export interface ExerciseBests {
  maxWeightKg: number | null;
  bestE1rmKg: number | null;
  maxReps: number | null;
  maxSetVolumeKg: number | null;
  maxDurationSeconds: number | null;
  maxDistanceM: number | null;
}

export const EMPTY_BESTS: ExerciseBests = {
  maxWeightKg: null,
  bestE1rmKg: null,
  maxReps: null,
  maxSetVolumeKg: null,
  maxDurationSeconds: null,
  maxDistanceM: null,
};

function maxOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

/** Best performances for one exercise across a list of its session entries. */
export function computeBests(entries: readonly SessionExercise[]): ExerciseBests {
  let bests: ExerciseBests = { ...EMPTY_BESTS };
  for (const entry of entries) {
    if (entry.skipped) continue;
    const tracking = entry.snapshot.trackingType;
    for (const set of entry.sets) {
      if (!isWorkingSet(set)) continue;
      const positive = (v: number | null) => (v !== null && v > 0 ? v : null);
      // Assistance is not an achievement; assisted sets only contribute reps.
      const load = tracking === 'assisted_bodyweight' ? null : positive(set.weightKg);
      bests = {
        maxWeightKg: hasLoadVolume(tracking) || tracking === 'weight_duration' ? maxOf(bests.maxWeightKg, load) : bests.maxWeightKg,
        bestE1rmKg: tracking === 'weight_reps' ? maxOf(bests.bestE1rmKg, estimateOneRepMax(load, set.reps)) : bests.bestE1rmKg,
        maxReps: maxOf(bests.maxReps, positive(set.reps)),
        maxSetVolumeKg: maxOf(bests.maxSetVolumeKg, positive(setVolumeKg(set, tracking))),
        maxDurationSeconds: maxOf(bests.maxDurationSeconds, positive(set.durationSeconds)),
        maxDistanceM: maxOf(bests.maxDistanceM, positive(set.distanceM)),
      };
    }
  }
  return bests;
}

export type RecordKind = keyof ExerciseBests;

export const RECORD_LABELS: Record<RecordKind, string> = {
  maxWeightKg: 'Heaviest weight',
  bestE1rmKg: 'Best estimated 1RM',
  maxReps: 'Most reps',
  maxSetVolumeKg: 'Best set volume',
  maxDurationSeconds: 'Longest time',
  maxDistanceM: 'Longest distance',
};

export interface PersonalRecord {
  exerciseId: string;
  exerciseName: string;
  kind: RecordKind;
  value: number;
  previous: number | null;
}

/**
 * Compares a session against prior bests. The first ever performance of an exercise is not a
 * "record" (there is nothing to beat), which avoids a flood of trivial PRs for new users.
 */
export function detectPersonalRecords(
  session: WorkoutSession,
  previousBests: ReadonlyMap<string, ExerciseBests>,
): PersonalRecord[] {
  const records: PersonalRecord[] = [];
  const byExercise = new Map<string, SessionExercise[]>();
  for (const e of session.exercises) {
    const list = byExercise.get(e.exerciseId) ?? [];
    list.push(e);
    byExercise.set(e.exerciseId, list);
  }
  for (const [exerciseId, entries] of byExercise) {
    const previous = previousBests.get(exerciseId);
    if (!previous) continue;
    const current = computeBests(entries);
    for (const kind of Object.keys(RECORD_LABELS) as RecordKind[]) {
      const value = current[kind];
      const before = previous[kind];
      if (value === null || before === null) continue;
      if (value > before + 1e-9) {
        records.push({ exerciseId, exerciseName: entries[0]!.snapshot.name, kind, value, previous: before });
      }
    }
  }
  return records;
}

export interface ProgressionSuggestion {
  weightKg: number | null;
  reps: number;
  reason: 'increase_weight' | 'increase_reps' | 'repeat';
}

/**
 * Double progression: once every working set reaches the top of the rep range, add a small
 * increment and return to the bottom of the range; otherwise aim for one more rep.
 */
export function suggestProgression(params: {
  previousSets: readonly WorkoutSet[];
  trackingType: TrackingType;
  repsMin: number | null;
  repsMax: number | null;
  incrementKg: number;
}): ProgressionSuggestion | null {
  const working = params.previousSets.filter((s) => isWorkingSet(s) && s.setType !== 'drop' && s.reps !== null && s.reps > 0);
  if (working.length === 0) return null;
  const min = params.repsMin ?? params.repsMax ?? 8;
  const max = Math.max(min, params.repsMax ?? params.repsMin ?? 12);

  if (params.trackingType === 'bodyweight_reps') {
    const best = Math.max(...working.map((s) => s.reps!));
    return { weightKg: null, reps: Math.min(best + 1, max), reason: best >= max ? 'repeat' : 'increase_reps' };
  }
  if (params.trackingType !== 'weight_reps' && params.trackingType !== 'weighted_bodyweight') return null;

  const topWeight = Math.max(...working.map((s) => s.weightKg ?? 0));
  const atTop = working.filter((s) => (s.weightKg ?? 0) === topWeight);
  const allHitTop = atTop.every((s) => s.reps! >= max);
  if (allHitTop && params.incrementKg > 0) {
    return { weightKg: Math.round((topWeight + params.incrementKg) * 1000) / 1000, reps: min, reason: 'increase_weight' };
  }
  const bestReps = Math.min(...atTop.map((s) => s.reps!));
  return { weightKg: topWeight, reps: Math.min(Math.max(bestReps + 1, min), max), reason: 'increase_reps' };
}
