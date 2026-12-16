/**
 * Editing meal names. Existing meals keep their key, so food already logged under a meal follows
 * a rename. New meals get a key from their name when saved.
 */
import { mealKeyFromName } from '@/features/profile/schemas';
import type { MealSlot } from '@/features/profile/types';

export const MAX_MEAL_SLOTS = 8;
export const MEAL_NAME_MAX = 40;

export interface MealSlotDraft {
  /** Stable row id: the meal key, or a temporary id for a meal added in this edit. */
  id: string;
  /** Null until a new meal is saved. */
  key: string | null;
  name: string;
}

export function draftsFromSlots(slots: readonly MealSlot[]): MealSlotDraft[] {
  return slots.map((s) => ({ id: s.key, key: s.key, name: s.name }));
}

const normalized = (name: string) => name.trim().normalize('NFKC').toLocaleLowerCase();

export type MealSlotsResult = { ok: true; slots: MealSlot[] } | { ok: false; message: string; invalidIds: string[] };

export function validateMealDrafts(drafts: readonly MealSlotDraft[]): MealSlotsResult {
  if (drafts.length === 0) return { ok: false, message: 'Keep at least one meal.', invalidIds: [] };
  if (drafts.length > MAX_MEAL_SLOTS) return { ok: false, message: `Up to ${MAX_MEAL_SLOTS} meals.`, invalidIds: [] };
  const empty = drafts.filter((d) => d.name.trim() === '').map((d) => d.id);
  if (empty.length > 0) return { ok: false, message: 'Name each meal.', invalidIds: empty };
  const long = drafts.filter((d) => d.name.trim().length > MEAL_NAME_MAX).map((d) => d.id);
  if (long.length > 0) return { ok: false, message: `Use ${MEAL_NAME_MAX} characters or fewer.`, invalidIds: long };
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const d of drafts) {
    const n = normalized(d.name);
    const first = seen.get(n);
    if (first) duplicates.push(first, d.id);
    else seen.set(n, d.id);
  }
  if (duplicates.length > 0) return { ok: false, message: 'Each meal needs a different name.', invalidIds: [...new Set(duplicates)] };

  const used = drafts.filter((d) => d.key !== null).map((d) => d.key!);
  const slots = drafts.map((d) => {
    if (d.key !== null) return { key: d.key, name: d.name.trim() };
    const key = mealKeyFromName(d.name.trim(), used);
    used.push(key);
    return { key, name: d.name.trim() };
  });
  return { ok: true, slots };
}

export function mealSlotsChanged(drafts: readonly MealSlotDraft[], saved: readonly MealSlot[]): boolean {
  if (drafts.length !== saved.length) return true;
  return drafts.some((d, i) => d.key !== saved[i]!.key || d.name.trim() !== saved[i]!.name);
}

/** Moves one item, returning a new array. Out-of-range or non-integer indexes leave the list unchanged. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < items.length;
  if (from === to || !valid(from) || !valid(to)) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}
