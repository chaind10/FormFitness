import { z } from 'zod';

import {
  ACTIVITY_LEVELS,
  ALLERGENS,
  DIETARY_PREFERENCES,
  EQUIPMENT,
  EXPERIENCE_LEVELS,
  GOAL_PACES,
  PRIMARY_GOALS,
  SEXES,
} from '@/features/profile/types';
import { ageOn, isValidDayKey, toDayKey, type DayKey } from '@/utils/dates';
import { hasUnsafeText } from '@/utils/text';

export const MIN_AGE = 13;
export const MAX_AGE = 100;

/** The same limits are enforced by the database (supabase/migrations). */
export const ProfileUpdateSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .max(80, 'Use 80 characters or fewer.')
      .refine((v) => !hasUnsafeText(v), 'Remove unsupported characters.')
      .nullable(),
    dateOfBirth: z
      .string()
      .nullable()
      .refine((v) => v === null || isValidDayKey(v), 'Enter a valid date.')
      .refine((v) => v === null || ageOn(v as DayKey, toDayKey()) >= MIN_AGE, 'FORM is available for people aged 13 and over.')
      .refine((v) => v === null || ageOn(v as DayKey, toDayKey()) <= MAX_AGE, 'Check the year you were born.'),
    sex: z.enum(SEXES).nullable(),
    heightCm: z.number().min(100, 'Height must be between 100 and 250 cm.').max(250, 'Height must be between 100 and 250 cm.').nullable(),
    unitSystem: z.enum(['metric', 'imperial']),
    activityLevel: z.enum(ACTIVITY_LEVELS).nullable(),
    experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
    equipment: z.array(z.enum(EQUIPMENT)).max(20),
    trainingDaysPerWeek: z.number().int().min(1).max(7).nullable(),
    dietaryPreferences: z.array(z.enum(DIETARY_PREFERENCES)).max(10),
    allergies: z.array(z.enum(ALLERGENS)).max(10),
    limitations: z.string().trim().max(1000, 'Use 1,000 characters or fewer.').nullable(),
    primaryGoal: z.enum(PRIMARY_GOALS).nullable(),
    secondaryGoals: z.array(z.enum(PRIMARY_GOALS)).max(4),
    goalPace: z.enum(GOAL_PACES),
    weekStartsOn: z.number().int().min(0).max(6),
    theme: z.enum(['system', 'dark', 'light']),
    hapticsEnabled: z.boolean(),
    autoStartRestTimer: z.boolean(),
    defaultRestSeconds: z.number().int().min(0).max(3600),
    mealSlots: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z0-9_]{1,40}$/),
          name: z.string().trim().min(1, 'Name each meal.').max(40, 'Use 40 characters or fewer.'),
        }),
      )
      .min(1, 'Keep at least one meal.')
      .max(8, 'Up to 8 meals.')
      .refine((slots) => new Set(slots.map((s) => s.key)).size === slots.length, 'Meal names must be unique.'),
  })
  .partial();

export type ProfileUpdate = z.output<typeof ProfileUpdateSchema>;
export type ProfileUpdateInput = z.input<typeof ProfileUpdateSchema>;

/** Creates a stable key for a custom meal name ("Pre-workout" → "pre_workout"). */
export function mealKeyFromName(name: string, existing: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32)
      .replace(/_+$/, '') || 'meal';
  let key = base;
  for (let i = 2; existing.includes(key); i++) key = `${base}_${i}`;
  return key;
}
