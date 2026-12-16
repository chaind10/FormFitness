/** Display formatting for sets, records and workout stats in the person's units. */
import type { TrackingType } from '@/features/exercises/types';
import type { RecordKind } from '@/features/workouts/logic/performance';
import type { WorkoutSet } from '@/features/workouts/types';
import { formatDistance, formatDuration, formatNumber, formatWeight, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

/** The records that mean something for an exercise, by how it is measured. */
export const RECORD_KINDS_FOR: Record<TrackingType, readonly RecordKind[]> = {
  weight_reps: ['maxWeightKg', 'bestE1rmKg', 'maxReps', 'maxSetVolumeKg'],
  bodyweight_reps: ['maxReps'],
  weighted_bodyweight: ['maxWeightKg', 'maxReps'],
  assisted_bodyweight: ['maxReps'],
  duration: ['maxDurationSeconds'],
  weight_duration: ['maxWeightKg', 'maxDurationSeconds'],
  distance_duration: ['maxDistanceM', 'maxDurationSeconds'],
};

export function formatRecordValue(kind: RecordKind, value: number, system: UnitSystem): string {
  switch (kind) {
    case 'maxWeightKg':
    case 'bestE1rmKg':
    case 'maxSetVolumeKg':
      return formatWeight(value, system, 1);
    case 'maxReps':
      return `${formatNumber(value)} ${value === 1 ? 'rep' : 'reps'}`;
    case 'maxDurationSeconds':
      return formatDuration(value);
    case 'maxDistanceM':
      return formatDistance(value, system);
  }
}

/** Load in the display unit without the unit label, e.g. "82.5". */
export function loadText(kg: number | null, system: UnitSystem): string {
  if (kg === null) return '';
  return formatNumber(weightFromKg(kg, system), 1);
}

/** Compact one-line description of a set, e.g. "80 kg × 8", "+10 kg × 6", "1:30". */
export function describeSet(set: WorkoutSet, tracking: TrackingType, system: UnitSystem): string {
  const unit = weightUnitLabel(system);
  const reps = set.reps ?? 0;
  const parts: string[] = [];
  switch (tracking) {
    case 'weight_reps':
      parts.push(`${loadText(set.weightKg, system) || '0'} ${unit} × ${reps}`);
      break;
    case 'bodyweight_reps':
      parts.push(`${reps} ${reps === 1 ? 'rep' : 'reps'}`);
      break;
    case 'weighted_bodyweight':
      parts.push(set.weightKg ? `+${loadText(set.weightKg, system)} ${unit} × ${reps}` : `${reps} reps`);
      break;
    case 'assisted_bodyweight':
      parts.push(set.weightKg ? `−${loadText(set.weightKg, system)} ${unit} × ${reps}` : `${reps} reps`);
      break;
    case 'duration':
      parts.push(formatDuration(set.durationSeconds ?? 0));
      break;
    case 'weight_duration':
      parts.push(`${loadText(set.weightKg, system) || '0'} ${unit} · ${formatDuration(set.durationSeconds ?? 0)}`);
      break;
    case 'distance_duration': {
      const bits: string[] = [];
      if (set.distanceM) bits.push(formatDistance(set.distanceM, system));
      if (set.durationSeconds) bits.push(formatDuration(set.durationSeconds));
      parts.push(bits.join(' · ') || '—');
      break;
    }
  }
  for (const seg of set.dropSegments) {
    if (seg.weightKg !== null || seg.reps !== null) parts.push(`${loadText(seg.weightKg, system) || '0'} × ${seg.reps ?? 0}`);
  }
  let text = parts.join(' → ');
  if (set.rpe !== null) text += ` @ RPE ${set.rpe}`;
  else if (set.rir !== null) text += ` · ${set.rir} RIR`;
  if (set.toFailure) text += ' · to failure';
  return text;
}

export function formatVolumeKg(kg: number, system: UnitSystem): string {
  if (!Number.isFinite(kg) || kg <= 0) return `0 ${weightUnitLabel(system)}`;
  const v = weightFromKg(kg, system);
  return v >= 10_000 ? `${formatNumber(v / 1000, 1)}k ${weightUnitLabel(system)}` : `${formatNumber(v)} ${weightUnitLabel(system)}`;
}
