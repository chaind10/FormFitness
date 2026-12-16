import { z } from 'zod';

import { GOAL_PACES, PRIMARY_GOALS } from '@/features/profile/types';
import { isValidDayKey } from '@/utils/dates';

const nullableInt = (min: number, max: number, message: string) =>
  z.number().int(message).min(min, message).max(max, message).nullable();

/** Mirrors the nutrition_targets table limits. */
export const TargetsInputSchema = z.object({
  effectiveFrom: z.string().refine(isValidDayKey, 'Invalid date.'),
  primaryGoal: z.enum(PRIMARY_GOALS),
  goalPace: z.enum(GOAL_PACES),
  caloriesKcal: nullableInt(1000, 6000, 'Calorie target should be between 1,000 and 6,000 kcal.'),
  proteinG: nullableInt(0, 400, 'Protein target should be between 0 and 400 g.'),
  carbsG: nullableInt(0, 1000, 'Carbohydrate target should be between 0 and 1,000 g.'),
  fatG: nullableInt(0, 400, 'Fat target should be between 0 and 400 g.'),
  waterMl: nullableInt(500, 8000, 'Water target should be between 0.5 and 8 L.'),
  workoutsPerWeek: nullableInt(1, 7, 'Workouts per week should be between 1 and 7.'),
  trackCalories: z.boolean(),
  trackMacros: z.boolean(),
  trackWater: z.boolean(),
});

export type TargetsInput = z.input<typeof TargetsInputSchema>;
