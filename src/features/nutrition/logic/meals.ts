import type { MealSlot } from '@/features/profile/types';

/**
 * The meal most likely being logged at this time of day. Uses the standard meal keys when the
 * person still has them, otherwise their first meal.
 */
export function mealForTime(slots: readonly MealSlot[], date: Date): string {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const preferred = minutes < 10 * 60 + 30 ? 'breakfast' : minutes < 15 * 60 ? 'lunch' : minutes >= 17 * 60 && minutes < 21 * 60 + 30 ? 'dinner' : 'snacks';
  if (slots.some((s) => s.key === preferred)) return preferred;
  return slots[0]?.key ?? 'snacks';
}

export function mealName(slots: readonly MealSlot[], key: string): string {
  return slots.find((s) => s.key === key)?.name ?? key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}
