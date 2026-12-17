/**
 * Helpers for the focused workout view (one exercise at a time, as in the designs): the TYPE
 * column of the set table, and the "Previous" and "Goal" lines above it.
 */
import type { TrackingType } from '@/features/exercises/types';
import type { ProgressionSuggestion } from '@/features/workouts/logic/performance';
import type { SessionExercise, SetTarget, WorkoutSession, WorkoutSet } from '@/features/workouts/types';
import { formatDistance, formatDuration, formatNumber, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

/* ------------------------------------ Set kinds ------------------------------------ */

/** What the TYPE column shows. "Failure" is a working set taken to failure. */
export type SetKind = 'normal' | 'drop' | 'failure' | 'warmup' | 'backoff' | 'amrap';

export const SET_KIND_LABELS: Record<SetKind, string> = {
  normal: 'Normal',
  drop: 'Drop',
  failure: 'Failure',
  warmup: 'Warmup',
  backoff: 'Back-off',
  amrap: 'AMRAP',
};

/** The kinds the TYPE button steps through, in the order of the designs' legend. */
export const SET_KIND_CYCLE = ['normal', 'drop', 'failure', 'warmup'] as const satisfies readonly SetKind[];
export type CycleKind = (typeof SET_KIND_CYCLE)[number];

export function setKind(set: Pick<WorkoutSet, 'setType' | 'toFailure'>): SetKind {
  switch (set.setType) {
    case 'warmup':
      return 'warmup';
    case 'drop':
      return 'drop';
    case 'backoff':
      return 'backoff';
    case 'amrap':
      return 'amrap';
    case 'working':
      return set.toFailure ? 'failure' : 'normal';
  }
}

/** The kind after this one: Normal → Drop → Failure → Warmup → Normal. Back-off and AMRAP go back to Normal. */
export function nextSetKind(set: Pick<WorkoutSet, 'setType' | 'toFailure'>): CycleKind {
  const index = (SET_KIND_CYCLE as readonly SetKind[]).indexOf(setKind(set));
  return index === -1 ? 'normal' : SET_KIND_CYCLE[(index + 1) % SET_KIND_CYCLE.length]!;
}

/** The change that gives a set a kind. Drop segments only survive on drop sets. */
export function setKindPatch(kind: CycleKind, set: Pick<WorkoutSet, 'dropSegments'>): Pick<WorkoutSet, 'setType' | 'toFailure' | 'dropSegments'> {
  switch (kind) {
    case 'normal':
      return { setType: 'working', toFailure: false, dropSegments: [] };
    case 'drop':
      return { setType: 'drop', toFailure: false, dropSegments: set.dropSegments };
    case 'failure':
      return { setType: 'working', toFailure: true, dropSegments: [] };
    case 'warmup':
      return { setType: 'warmup', toFailure: false, dropSegments: [] };
  }
}

/* ------------------------------- Previous and goal --------------------------------- */

function load(kg: number, system: UnitSystem): string {
  return `${formatNumber(weightFromKg(kg, system), 1)} ${weightUnitLabel(system)}`;
}

/** Ranks sets for "best": more load (less assistance), then more reps, time or distance. */
function rank(set: WorkoutSet, tracking: TrackingType): number[] {
  const kg = set.weightKg ?? 0;
  return [tracking === 'assisted_bodyweight' ? -kg : kg, set.reps ?? 0, set.durationSeconds ?? 0, set.distanceM ?? 0];
}

/** The best finished working set, or null. */
export function topSet(sets: readonly WorkoutSet[], tracking: TrackingType): WorkoutSet | null {
  let best: WorkoutSet | null = null;
  for (const set of sets) {
    if (set.setType === 'warmup' || set.completedAt === null) continue;
    if (!best) {
      best = set;
      continue;
    }
    const a = rank(set, tracking);
    const b = rank(best, tracking);
    const k = a.findIndex((v, i) => v !== b[i]);
    if (k !== -1 && a[k]! > b[k]!) best = set;
  }
  return best;
}

/** One set in a few characters: "70 kg × 8", "12 reps", "01:30". */
export function shortSet(set: Pick<WorkoutSet, 'weightKg' | 'reps' | 'durationSeconds' | 'distanceM'>, tracking: TrackingType, system: UnitSystem): string {
  const reps = set.reps ?? 0;
  switch (tracking) {
    case 'weight_reps':
      return `${load(set.weightKg ?? 0, system)} × ${reps}`;
    case 'weighted_bodyweight':
      return set.weightKg ? `+${load(set.weightKg, system)} × ${reps}` : `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
    case 'assisted_bodyweight':
      return set.weightKg ? `−${load(set.weightKg, system)} × ${reps}` : `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
    case 'bodyweight_reps':
      return `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
    case 'duration':
      return formatDuration(set.durationSeconds ?? 0);
    case 'weight_duration':
      return `${load(set.weightKg ?? 0, system)} · ${formatDuration(set.durationSeconds ?? 0)}`;
    case 'distance_duration':
      return [set.distanceM ? formatDistance(set.distanceM, system) : null, set.durationSeconds ? formatDuration(set.durationSeconds) : null].filter(Boolean).join(' · ') || '—';
  }
}

/** "Previous: 70 kg × 8" — last time's best working set. */
export function previousSummary(previousDone: readonly WorkoutSet[], tracking: TrackingType, system: UnitSystem): string | null {
  const top = topSet(previousDone, tracking);
  return top ? shortSet(top, tracking, system) : null;
}

function repsRange(t: Pick<SetTarget, 'repsMin' | 'repsMax'>): string | null {
  const low = t.repsMin ?? t.repsMax;
  const high = t.repsMax ?? t.repsMin;
  if (low === null || high === null) return null;
  return low === high ? String(low) : `${low}–${high}`;
}

/**
 * "Goal: 72.5 kg × 8 × 3": today's suggestion from last time when there is one, otherwise the
 * routine's target, times the number of working sets. Null when there is nothing to aim for.
 */
export function goalSummary(exercise: Pick<SessionExercise, 'sets' | 'targets' | 'snapshot'>, progression: ProgressionSuggestion | null, system: UnitSystem): string | null {
  const tracking = exercise.snapshot.trackingType;
  const working = exercise.sets.filter((s) => s.setType !== 'warmup').length;
  if (working === 0) return null;
  const times = `× ${working}`;
  if (progression) {
    const weighted = tracking === 'weight_reps' || tracking === 'weighted_bodyweight' || tracking === 'assisted_bodyweight';
    if (weighted && progression.weightKg !== null && (tracking === 'weight_reps' || progression.weightKg > 0)) {
      return `${shortSet({ weightKg: progression.weightKg, reps: progression.reps, durationSeconds: null, distanceM: null }, tracking, system)} ${times}`;
    }
    if (tracking !== 'duration' && tracking !== 'weight_duration' && tracking !== 'distance_duration') {
      return `${progression.reps} ${progression.reps === 1 ? 'rep' : 'reps'} ${times}`;
    }
  }
  const target = exercise.targets.find((t) => t.setType !== 'warmup');
  if (!target) return null;
  const reps = repsRange(target);
  const kg = target.weightKg;
  switch (tracking) {
    case 'weight_reps':
      if (kg !== null && reps) return `${load(kg, system)} × ${reps} ${times}`;
      return reps ? `${reps} reps ${times}` : null;
    case 'weighted_bodyweight':
    case 'assisted_bodyweight':
      if (kg && reps) return `${tracking === 'weighted_bodyweight' ? '+' : '−'}${load(kg, system)} × ${reps} ${times}`;
      return reps ? `${reps} reps ${times}` : null;
    case 'bodyweight_reps':
      return reps ? `${reps} reps ${times}` : null;
    case 'duration':
      return target.durationSeconds ? `${formatDuration(target.durationSeconds)} ${times}` : null;
    case 'weight_duration':
      return target.durationSeconds ? `${kg !== null ? `${load(kg, system)} · ` : ''}${formatDuration(target.durationSeconds)} ${times}` : null;
    case 'distance_duration':
      return target.distanceM ? `${formatDistance(target.distanceM, system)} ${times}` : target.durationSeconds ? `${formatDuration(target.durationSeconds)} ${times}` : null;
  }
}

/* ------------------------------------ Up next -------------------------------------- */

export interface UpNextItem {
  index: number;
  exercise: SessionExercise;
  /** Sets not ticked yet. */
  setsLeft: number;
}

/**
 * The other exercises that still have sets to do, starting after the focused one and wrapping
 * round to any left unfinished earlier. Skipped exercises are left out.
 */
export function upNextList(session: Pick<WorkoutSession, 'exercises'>, focusIndex: number): UpNextItem[] {
  const list = session.exercises;
  const out: UpNextItem[] = [];
  for (let step = 1; step < list.length; step += 1) {
    const index = (focusIndex + step) % list.length;
    const exercise = list[index];
    if (!exercise || exercise.skipped) continue;
    const setsLeft = exercise.sets.filter((s) => s.completedAt === null).length;
    if (setsLeft > 0) out.push({ index, exercise, setsLeft });
  }
  return out;
}

/** "02 / 06": the focused exercise's place in the workout, zero-padded as in the designs. */
export function positionLabel(index: number, total: number): string {
  if (total <= 0) return '00 / 00';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.min(Math.max(index, 0), total - 1) + 1)} / ${pad(total)}`;
}
