/**
 * The diary day and meal a food screen logs to. Both come from route params, which can be
 * typed into a link, so they are validated: an unknown meal falls back to the meal for the time
 * of day and a day outside the diary's range falls back to today.
 */
import { mealForTime } from '@/features/nutrition/logic/meals';
import type { MealSlot } from '@/features/profile/types';
import { addDays, diffInDays, isValidDayKey, toDayKey, type DayKey } from '@/utils/dates';

/** How far ahead food can be planned. Past days are open up to the diary's history limit. */
export const MAX_FUTURE_DIARY_DAYS = 30;
export const MAX_PAST_DIARY_DAYS = 366 * 10;

export function isDiaryDayInRange(day: DayKey, today: DayKey): boolean {
  const diff = diffInDays(today, day);
  return diff <= MAX_FUTURE_DIARY_DAYS && diff >= -MAX_PAST_DIARY_DAYS;
}

export function parseDiaryDay(value: unknown, today: DayKey = toDayKey()): DayKey {
  return isValidDayKey(value) && isDiaryDayInRange(value, today) ? value : today;
}

export function parseMealKey(value: unknown, slots: readonly MealSlot[], now: Date = new Date()): string {
  return typeof value === 'string' && slots.some((s) => s.key === value) ? value : mealForTime(slots, now);
}

const MEAL_KEY_FORMAT = /^[a-z0-9_]{1,40}$/;

/**
 * A meal to show from a link. Unlike `parseMealKey`, a well-formed key that is no longer one of
 * the person's meals is kept, so food logged under a meal they since removed can still be opened.
 */
export function parseMealParam(value: unknown, slots: readonly MealSlot[], now: Date = new Date()): string {
  return typeof value === 'string' && MEAL_KEY_FORMAT.test(value) ? value : mealForTime(slots, now);
}

export function clampDiaryDay(day: DayKey, today: DayKey): DayKey {
  if (diffInDays(today, day) > MAX_FUTURE_DIARY_DAYS) return addDays(today, MAX_FUTURE_DIARY_DAYS);
  if (diffInDays(today, day) < -MAX_PAST_DIARY_DAYS) return addDays(today, -MAX_PAST_DIARY_DAYS);
  return day;
}

/** Accepts a serving count from a link only when it is a sensible number. */
export function parseQuantityParam(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,3}(\.\d{1,3})?$/.test(value)) return null;
  const n = Number(value);
  return n > 0 && n <= 100 ? n : null;
}
