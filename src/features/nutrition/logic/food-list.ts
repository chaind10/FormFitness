/**
 * Builds the rows of food search: saved foods (favourites, recents, custom foods, recipes) and
 * catalogue results, each food shown once, in the order the person most likely wants.
 */
import type { FoodItem, FoodSource } from '@shared/food-model.ts';

import { normalizeSearchText } from '@/features/exercises/logic/library';
import { snapshotFood } from '@/features/nutrition/logic/nutrients';
import type { FoodSnapshot } from '@/features/nutrition/types';

export interface FoodChoice {
  /** Unique within a list. */
  key: string;
  foodId: string;
  title: string;
  brand: string | null;
  source: FoodSource;
  incomplete: boolean;
  /** What a one-tap add logs. */
  snapshot: FoodSnapshot;
  quantity: number;
  /** Full food when known; saved snapshots don't carry every serving. */
  item: FoodItem | null;
}

export function defaultServing(item: FoodItem) {
  return item.servings.find((s) => s.id === item.defaultServingId) ?? item.servings[0] ?? null;
}

export function choiceFromItem(item: FoodItem, keyPrefix: string): FoodChoice | null {
  const serving = defaultServing(item);
  if (!serving) return null;
  return {
    key: `${keyPrefix}:${item.id}`,
    foodId: item.id,
    title: item.name,
    brand: item.brand ?? null,
    source: item.source,
    incomplete: item.isIncomplete === true || item.nutrientsPer100.energy_kcal === undefined,
    snapshot: snapshotFood(item, serving),
    quantity: 1,
    item,
  };
}

export function choiceFromSnapshot(snapshot: FoodSnapshot, quantity: number, keyPrefix: string): FoodChoice {
  return {
    key: `${keyPrefix}:${snapshot.foodId}`,
    foodId: snapshot.foodId,
    title: snapshot.name,
    brand: snapshot.brand,
    source: snapshot.source,
    incomplete: snapshot.nutrientsPer100.energy_kcal === undefined,
    snapshot,
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    item: null,
  };
}

/** The search words, normalised the same way as food names. */
export function queryWords(query: string): string[] {
  return query.slice(0, 80).split(/\s+/).map(normalizeSearchText).filter(Boolean);
}

export function matchesWords(choice: Pick<FoodChoice, 'title' | 'brand'>, words: readonly string[]): boolean {
  if (words.length === 0) return true;
  const text = normalizeSearchText(`${choice.title} ${choice.brand ?? ''}`);
  return words.every((w) => text.includes(w));
}

/**
 * Removes foods already shown in an earlier list, so each food appears once and in its most
 * personal form (a favourite before the same food from the catalogue).
 */
export function dedupeChoiceLists(lists: readonly (readonly FoodChoice[])[]): FoodChoice[][] {
  const seen = new Set<string>();
  return lists.map((list) =>
    list.filter((c) => {
      if (seen.has(c.foodId)) return false;
      seen.add(c.foodId);
      return true;
    }),
  );
}

/** A saved snapshot as a food that can be shown and logged when its source is unavailable. */
export function snapshotToItem(snapshot: FoodSnapshot): FoodItem {
  const servings = [{ id: snapshot.servingId, label: snapshot.servingLabel, amount: snapshot.servingAmount }];
  const base = { id: `100${snapshot.baseUnit}`, label: `100 ${snapshot.baseUnit}`, amount: 100 };
  if (!servings.some((s) => s.id === base.id || (s.amount === 100 && s.label === base.label))) servings.push(base);
  const item: FoodItem = {
    id: snapshot.foodId,
    source: snapshot.source,
    sourceId: snapshot.foodId.slice(snapshot.foodId.indexOf(':') + 1),
    name: snapshot.name,
    baseUnit: snapshot.baseUnit,
    nutrientsPer100: { ...snapshot.nutrientsPer100 },
    servings,
    defaultServingId: snapshot.servingId,
  };
  if (snapshot.brand) item.brand = snapshot.brand;
  if (snapshot.imageUrl) item.imageUrl = snapshot.imageUrl;
  if (snapshot.nutrientsPer100.energy_kcal === undefined) item.isIncomplete = true;
  return item;
}
