import { getCatalogExercise } from '@/features/exercises/catalog/exercises';
import { toExerciseSnapshot, type ExerciseSnapshot } from '@/features/exercises/types';
import type { FoodSnapshot } from '@/features/nutrition/types';
import { emptySet, type SessionExercise, type SetType, type WorkoutSession, type WorkoutSet } from '@/features/workouts/types';

let counter = 0;
export const seqId = (): string => {
  counter += 1;
  return `id-${counter}`;
};

export function snapshot(exerciseId: string): ExerciseSnapshot {
  const exercise = getCatalogExercise(exerciseId);
  if (!exercise) throw new Error(`Unknown exercise ${exerciseId}`);
  return toExerciseSnapshot(exercise);
}

export function doneSet(
  weightKg: number | null,
  reps: number | null,
  extra: Partial<WorkoutSet> & { setType?: SetType } = {},
): WorkoutSet {
  return { ...emptySet(seqId(), extra.setType ?? 'working'), weightKg, reps, completedAt: '2026-12-16T10:00:00.000Z', ...extra };
}

export function sessionExercise(exerciseId: string, sets: WorkoutSet[], extra: Partial<SessionExercise> = {}): SessionExercise {
  return {
    id: seqId(),
    exerciseId,
    snapshot: snapshot(exerciseId),
    supersetGroup: null,
    restSeconds: null,
    notes: null,
    skipped: false,
    substitutedFromExerciseId: null,
    targets: [],
    sets,
    ...extra,
  };
}

export function session(exercises: SessionExercise[], extra: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: seqId(),
    routineId: null,
    name: 'Test workout',
    startedAt: '2026-12-16T09:00:00.000Z',
    endedAt: '2026-12-16T10:00:00.000Z',
    status: 'completed',
    notes: null,
    rating: null,
    bodyweightKg: null,
    exercises,
    createdAt: '2026-12-16T09:00:00.000Z',
    updatedAt: '2026-12-16T10:00:00.000Z',
    ...extra,
  };
}

export function foodSnapshot(extra: Partial<FoodSnapshot> = {}): FoodSnapshot {
  return {
    foodId: 'bundled:chicken-breast',
    source: 'bundled',
    name: 'Chicken breast, cooked',
    brand: null,
    baseUnit: 'g',
    nutrientsPer100: { energy_kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 },
    servingId: '100g',
    servingLabel: '100 g',
    servingAmount: 100,
    imageUrl: null,
    ...extra,
  };
}
