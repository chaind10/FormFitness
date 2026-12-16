/**
 * Nutrient arithmetic for diary entries, meals, days and recipes.
 *
 * Unknown values stay unknown: a total for a nutrient is reported together with how many entries
 * did not list it, so the UI can show "at least 12 g" instead of a misleading exact number.
 */

import {
  ATTRIBUTION,
  type FoodItem,
  NUTRIENT_KEYS,
  type NutrientKey,
  type Nutrients,
  roundNutrient,
  type ServingOption,
} from '@shared/food-model.ts';

import type { DiaryEntry, FoodSnapshot, Recipe, RecipeIngredient } from '@/features/nutrition/types';
import { InputRangeError } from '@/utils/errors';

export const MAX_ENTRY_AMOUNT = 10_000; // g or ml in a single entry
export const MAX_QUANTITY = 100; // servings in a single entry

export function scaleNutrients(per100: Nutrients, amount: number): Nutrients {
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('amount must be a non-negative number');
  const out: Nutrients = {};
  for (const key of NUTRIENT_KEYS) {
    const v = per100[key];
    if (v === undefined) continue;
    out[key] = roundNutrient((v * amount) / 100);
  }
  return out;
}

export interface NutrientTotals {
  totals: Nutrients;
  /** Number of items that did not report each nutrient (only keys reported by at least one item). */
  missing: Partial<Record<NutrientKey, number>>;
  count: number;
}

export function sumNutrients(items: readonly Nutrients[]): NutrientTotals {
  const totals: Nutrients = {};
  const present: Partial<Record<NutrientKey, number>> = {};
  for (const item of items) {
    for (const key of NUTRIENT_KEYS) {
      const v = item[key];
      if (v === undefined || !Number.isFinite(v)) continue;
      totals[key] = roundNutrient((totals[key] ?? 0) + v);
      present[key] = (present[key] ?? 0) + 1;
    }
  }
  const missing: Partial<Record<NutrientKey, number>> = {};
  for (const key of Object.keys(present) as NutrientKey[]) {
    const gap = items.length - (present[key] ?? 0);
    if (gap > 0) missing[key] = gap;
  }
  return { totals, missing, count: items.length };
}

export function validateQuantity(quantity: number, servingAmount: number): string | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return 'Enter an amount greater than zero.';
  if (quantity > MAX_QUANTITY) return `Enter ${MAX_QUANTITY} servings or fewer.`;
  if (!Number.isFinite(servingAmount) || servingAmount <= 0) return 'This serving size is invalid.';
  if (quantity * servingAmount > MAX_ENTRY_AMOUNT) return 'That amount is too large for one entry.';
  return null;
}

export function snapshotFood(food: FoodItem, serving: ServingOption): FoodSnapshot {
  return {
    foodId: food.id,
    source: food.source,
    name: food.name,
    brand: food.brand ?? null,
    baseUnit: food.baseUnit,
    nutrientsPer100: { ...food.nutrientsPer100 },
    servingId: serving.id,
    servingLabel: serving.label,
    servingAmount: serving.amount,
    imageUrl: food.imageUrl ?? null,
  };
}

/** Computes amount and nutrients for an entry. Throws on invalid quantities. */
export function computeEntry(food: FoodSnapshot, quantity: number): { amount: number; nutrients: Nutrients } {
  const problem = validateQuantity(quantity, food.servingAmount);
  if (problem) throw new InputRangeError(problem);
  const amount = roundNutrient(quantity * food.servingAmount);
  return { amount, nutrients: scaleNutrients(food.nutrientsPer100, amount) };
}

export interface DaySummary {
  totals: NutrientTotals;
  byMeal: Record<string, NutrientTotals>;
}

export function summarizeDay(entries: readonly DiaryEntry[], mealKeys: readonly string[]): DaySummary {
  const byMeal: Record<string, NutrientTotals> = {};
  for (const key of mealKeys) byMeal[key] = sumNutrients(entries.filter((e) => e.mealKey === key).map((e) => e.nutrients));
  // Entries whose meal was removed from settings still count toward the day.
  for (const e of entries) {
    if (!byMeal[e.mealKey]) byMeal[e.mealKey] = sumNutrients(entries.filter((x) => x.mealKey === e.mealKey).map((x) => x.nutrients));
  }
  return { totals: sumNutrients(entries.map((e) => e.nutrients)), byMeal };
}

/** Share of energy from each macronutrient (0–1); null when there is no energy from macros. */
export function macroEnergySplit(n: Nutrients): { protein: number; carbs: number; fat: number } | null {
  const p = (n.protein_g ?? 0) * 4;
  const c = (n.carbs_g ?? 0) * 4;
  const f = (n.fat_g ?? 0) * 9;
  const total = p + c + f;
  if (total <= 0) return null;
  return { protein: p / total, carbs: c / total, fat: f / total };
}

export interface RecipeNutrition {
  totals: Nutrients;
  /** Sum of ingredient amounts (ml treated as g, which is approximate for non-water liquids). */
  rawWeight: number;
  finalWeight: number;
  perServing: Nutrients;
  per100: Nutrients;
  servingAmount: number;
  hasLiquidIngredients: boolean;
}

export function computeRecipeNutrition(recipe: Pick<Recipe, 'servings' | 'cookedWeightG' | 'ingredients'>): RecipeNutrition {
  if (!Number.isInteger(recipe.servings) || recipe.servings < 1 || recipe.servings > 100) {
    throw new InputRangeError('A recipe must make between 1 and 100 servings.');
  }
  if (recipe.ingredients.length === 0) throw new InputRangeError('Add at least one ingredient.');
  const rawWeight = recipe.ingredients.reduce((sum, i: RecipeIngredient) => sum + i.amount, 0);
  if (!(rawWeight > 0)) throw new InputRangeError('Ingredients must have a weight.');
  if (recipe.cookedWeightG !== null && (!(recipe.cookedWeightG > 0) || recipe.cookedWeightG > 50_000)) {
    throw new InputRangeError('Cooked weight must be between 1 g and 50 kg.');
  }
  const totals = sumNutrients(recipe.ingredients.map((i) => scaleNutrients(i.food.nutrientsPer100, i.amount))).totals;
  const finalWeight = recipe.cookedWeightG ?? rawWeight;
  const per100: Nutrients = {};
  for (const key of NUTRIENT_KEYS) {
    const v = totals[key];
    if (v !== undefined) per100[key] = roundNutrient((v / finalWeight) * 100);
  }
  const perServing: Nutrients = {};
  for (const key of NUTRIENT_KEYS) {
    const v = totals[key];
    if (v !== undefined) perServing[key] = roundNutrient(v / recipe.servings);
  }
  return {
    totals,
    rawWeight: roundNutrient(rawWeight),
    finalWeight: roundNutrient(finalWeight),
    perServing,
    per100,
    servingAmount: roundNutrient(finalWeight / recipe.servings),
    hasLiquidIngredients: recipe.ingredients.some((i) => i.food.baseUnit === 'ml'),
  };
}

/** Exposes a recipe as a loggable food. */
export function recipeAsFood(recipe: Recipe): FoodItem {
  const n = computeRecipeNutrition(recipe);
  const servingAmount = n.servingAmount;
  return {
    id: `recipe:${recipe.id}`,
    source: 'recipe',
    sourceId: recipe.id,
    name: recipe.name,
    baseUnit: 'g',
    nutrientsPer100: n.per100,
    servings: [
      { id: 'serving', label: `1 serving (${Math.round(servingAmount)} g)`, amount: servingAmount },
      { id: '100g', label: '100 g', amount: 100 },
    ],
    defaultServingId: 'serving',
    attribution: 'Your recipe',
  };
}

export { ATTRIBUTION };
