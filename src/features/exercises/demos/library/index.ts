import { BACK_DEMOS } from '@/features/exercises/demos/library/back';
import { CARDIO_DEMOS } from '@/features/exercises/demos/library/cardio';
import { CHEST_DEMOS } from '@/features/exercises/demos/library/chest';
import { CORE_DEMOS } from '@/features/exercises/demos/library/core';
import { LEG_DEMOS } from '@/features/exercises/demos/library/legs';
import { UPPER_DEMOS } from '@/features/exercises/demos/library/upper';
import type { ExerciseDemo } from '@/features/exercises/demos/types';

/** Every exercise demonstration, by area. Each built-in exercise has exactly one. */
export const ALL_DEMOS: readonly ExerciseDemo[] = [...CHEST_DEMOS, ...BACK_DEMOS, ...UPPER_DEMOS, ...LEG_DEMOS, ...CORE_DEMOS, ...CARDIO_DEMOS];

const BY_ID = new Map(ALL_DEMOS.map((demo) => [demo.exerciseId, demo]));

/** The demonstration for an exercise, or undefined for custom exercises. */
export function demoFor(exerciseId: string): ExerciseDemo | undefined {
  return BY_ID.get(exerciseId);
}
