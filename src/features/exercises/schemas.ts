import { z } from 'zod';

import { EXERCISE_CATEGORIES, MOVEMENT_PATTERNS, MUSCLES, TRACKING_TYPES } from '@/features/exercises/types';
import { EQUIPMENT, EXPERIENCE_LEVELS } from '@/features/profile/types';

const lines = (max: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength, `Keep each line under ${maxLength} characters.`)).max(max);

/** Mirrors the exercises table limits. */
export const CustomExerciseSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the exercise.').max(120, 'Use 120 characters or fewer.'),
    description: z.string().trim().max(2000),
    instructions: lines(20, 500),
    primaryMuscles: z.array(z.enum(MUSCLES)).min(1, 'Choose at least one main muscle.').max(8),
    secondaryMuscles: z.array(z.enum(MUSCLES)).max(12),
    equipment: z.array(z.enum(EQUIPMENT)).max(6),
    difficulty: z.enum(EXPERIENCE_LEVELS),
    movementPattern: z.enum(MOVEMENT_PATTERNS),
    category: z.enum(EXERCISE_CATEGORIES),
    trackingType: z.enum(TRACKING_TYPES),
  })
  .refine((e) => !e.primaryMuscles.some((m) => e.secondaryMuscles.includes(m)), {
    message: 'A muscle cannot be both main and secondary.',
    path: ['secondaryMuscles'],
  })
  .refine((e) => (e.category === 'cardio') === (e.movementPattern === 'cardio'), {
    message: 'Cardio exercises use the cardio movement type.',
    path: ['movementPattern'],
  });

export type CustomExerciseInput = z.infer<typeof CustomExerciseSchema>;
