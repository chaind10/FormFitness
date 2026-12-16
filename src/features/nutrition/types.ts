import type { BaseUnit, FoodSource, Nutrients, ServingOption } from '@shared/food-model.ts';

import type { DayKey } from '@/utils/dates';

/**
 * The food data captured at logging time. Diary entries keep this snapshot so later changes to a
 * food (database corrections, edited custom foods) never alter past days.
 */
export interface FoodSnapshot {
  foodId: string;
  source: FoodSource;
  name: string;
  brand: string | null;
  baseUnit: BaseUnit;
  nutrientsPer100: Nutrients;
  servingId: string;
  servingLabel: string;
  /** Base units (g or ml) in one serving. */
  servingAmount: number;
  imageUrl: string | null;
}

export interface DiaryEntry {
  id: string;
  dayKey: DayKey;
  mealKey: string;
  food: FoodSnapshot;
  /** Number of servings. */
  quantity: number;
  /** Total base units eaten (quantity × servingAmount). */
  amount: number;
  /** Nutrients for this entry, computed once at logging/editing time. */
  nutrients: Nutrients;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface WaterLog {
  id: string;
  dayKey: DayKey;
  amountMl: number;
  loggedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeIngredient {
  id: string;
  food: FoodSnapshot;
  quantity: number;
  amount: number;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  /** Optional cooked weight; when set, per-100 g values reflect the finished dish. */
  cookedWeightG: number | null;
  instructions: string | null;
  ingredients: RecipeIngredient[];
  createdAt: string;
  updatedAt: string;
}

export interface FoodFavorite {
  id: string;
  food: FoodSnapshot;
  createdAt: string;
  updatedAt: string;
}

/** A food the user created. Exposed to the rest of the app as a FoodItem with id `custom:<id>`. */
export interface CustomFoodRecord {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  baseUnit: BaseUnit;
  nutrientsPer100: Nutrients;
  servings: ServingOption[];
  defaultServingId: string;
  createdAt: string;
  updatedAt: string;
}
