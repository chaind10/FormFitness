import { z } from 'zod';

import { SET_TYPES, type WorkoutSet } from '@/features/workouts/types';

/**
 * Validation limits for logged sets. The same limits are enforced by CHECK constraints in the
 * database (supabase/migrations), so client and server always agree.
 */
export const SET_LIMITS = {
  maxWeightKg: 1000,
  maxReps: 1000,
  maxDurationSeconds: 86_400,
  maxDistanceM: 1_000_000,
  maxDropSegments: 10,
  maxNotes: 500,
  minIncline: -10,
  maxIncline: 40,
  minHeartRate: 30,
  maxHeartRate: 250,
  maxElevationM: 10_000,
} as const;

const nullableNumber = (min: number, max: number, message: string) =>
  z.number().min(min, message).max(max, message).nullable();
const nullableInt = (min: number, max: number, message: string) =>
  z.number().int(message).min(min, message).max(max, message).nullable();

export const TEMPO_RE = /^[0-9X]{1,2}(-[0-9X]{1,2}){3}$/;

export const DropSegmentSchema = z.object({
  weightKg: nullableNumber(0, SET_LIMITS.maxWeightKg, 'Weight must be between 0 and 1,000 kg.'),
  reps: nullableInt(0, SET_LIMITS.maxReps, 'Reps must be a whole number up to 1,000.'),
});

export const WorkoutSetValuesSchema = z
  .object({
    setType: z.enum(SET_TYPES),
    weightKg: nullableNumber(0, SET_LIMITS.maxWeightKg, 'Weight must be between 0 and 1,000 kg.'),
    reps: nullableInt(0, SET_LIMITS.maxReps, 'Reps must be a whole number up to 1,000.'),
    durationSeconds: nullableInt(0, SET_LIMITS.maxDurationSeconds, 'Time must be under 24 hours.'),
    distanceM: nullableNumber(0, SET_LIMITS.maxDistanceM, 'Distance must be under 1,000 km.'),
    rpe: z
      .number()
      .min(1, 'RPE must be between 1 and 10.')
      .max(10, 'RPE must be between 1 and 10.')
      .refine((v) => Number.isInteger(v * 2), 'RPE uses half steps, like 7.5.')
      .nullable(),
    rir: nullableInt(0, 10, 'Reps in reserve must be between 0 and 10.'),
    toFailure: z.boolean(),
    assistedReps: nullableInt(0, 100, 'Assisted reps must be between 0 and 100.'),
    tempo: z.string().regex(TEMPO_RE, 'Tempo looks like 3-1-1-0.').nullable(),
    notes: z.string().max(SET_LIMITS.maxNotes, 'Notes must be 500 characters or fewer.').nullable(),
    dropSegments: z.array(DropSegmentSchema).max(SET_LIMITS.maxDropSegments, 'Up to 10 drop segments.'),
    inclinePct: nullableNumber(SET_LIMITS.minIncline, SET_LIMITS.maxIncline, 'Incline must be between -10% and 40%.'),
    avgHeartRate: nullableInt(SET_LIMITS.minHeartRate, SET_LIMITS.maxHeartRate, 'Heart rate must be between 30 and 250 bpm.'),
    elevationGainM: nullableNumber(0, SET_LIMITS.maxElevationM, 'Elevation must be under 10,000 m.'),
  })
  .superRefine((set, ctx) => {
    if (set.assistedReps !== null && set.reps !== null && set.assistedReps > set.reps) {
      ctx.addIssue({ code: 'custom', message: 'Assisted reps cannot exceed total reps.', path: ['assistedReps'] });
    }
    if (set.rpe !== null && set.rir !== null && Math.abs(10 - set.rpe - set.rir) > 2) {
      ctx.addIssue({ code: 'custom', message: 'RPE and reps in reserve disagree. Use one or the other.', path: ['rir'] });
    }
  });

/** Returns the first validation problem as a friendly message, or null when valid. */
export function validateSetValues(set: WorkoutSet): string | null {
  const result = WorkoutSetValuesSchema.safeParse(set);
  if (result.success) return null;
  return result.error.issues[0]?.message ?? 'Invalid set.';
}

export const SetTargetSchema = z
  .object({
    setType: z.enum(SET_TYPES),
    repsMin: z.number().int().min(0).max(SET_LIMITS.maxReps).nullable(),
    repsMax: z.number().int().min(0).max(SET_LIMITS.maxReps).nullable(),
    weightKg: z.number().min(0).max(SET_LIMITS.maxWeightKg).nullable(),
    durationSeconds: z.number().int().min(0).max(SET_LIMITS.maxDurationSeconds).nullable(),
    distanceM: z.number().min(0).max(SET_LIMITS.maxDistanceM).nullable(),
  })
  .refine((t) => t.repsMin === null || t.repsMax === null || t.repsMin <= t.repsMax, {
    message: 'The lowest rep target must not be above the highest.',
    path: ['repsMax'],
  });

export const ROUTINE_LIMITS = { maxExercises: 50, maxTargets: 30, maxName: 80, maxNotes: 2000 } as const;

/** Mirrors the routines table limits. Exercise snapshots are produced by the app, not typed. */
export const RoutineDraftSchema = z.object({
  name: z.string().trim().min(1, 'Name your routine.').max(ROUTINE_LIMITS.maxName, 'Use 80 characters or fewer.'),
  notes: z.string().trim().max(ROUTINE_LIMITS.maxNotes, 'Use 2,000 characters or fewer.').nullable(),
  scheduledWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
  exercises: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        exerciseId: z.string().min(1).max(80),
        snapshot: z.object({ id: z.string(), name: z.string().min(1).max(120) }).passthrough(),
        supersetGroup: z.number().int().min(1).max(50).nullable(),
        restSeconds: z.number().int().min(0).max(3600).nullable(),
        notes: z.string().max(1000, 'Exercise notes must be 1,000 characters or fewer.').nullable(),
        targets: z.array(SetTargetSchema).max(ROUTINE_LIMITS.maxTargets, 'Up to 30 sets per exercise.'),
      }),
    )
    .max(ROUTINE_LIMITS.maxExercises, 'Up to 50 exercises per routine.'),
});
