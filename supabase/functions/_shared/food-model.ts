/**
 * Unified food data model shared by the FORM app and Supabase Edge Functions.
 *
 * This file must stay dependency-free (no npm or Deno imports) so it can be bundled by Metro,
 * executed by Jest and imported by Deno with an explicit `.ts` extension.
 *
 * Conventions
 * - Nutrients are always expressed per 100 units of the food's base unit (100 g or 100 ml).
 * - A missing nutrient key means "unknown", which is different from 0.
 * - Serving sizes are expressed as an amount of the base unit (e.g. "1 cup" = 240 g).
 */

export const NUTRIENT_KEYS = [
  'energy_kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
  'sugars_g',
  'added_sugars_g',
  'saturated_fat_g',
  'trans_fat_g',
  'monounsaturated_fat_g',
  'polyunsaturated_fat_g',
  'cholesterol_mg',
  'sodium_mg',
  'potassium_mg',
  'calcium_mg',
  'iron_mg',
  'magnesium_mg',
  'zinc_mg',
  'vitamin_a_ug',
  'vitamin_c_mg',
  'vitamin_d_ug',
  'vitamin_b12_ug',
  'caffeine_mg',
  'alcohol_g',
] as const;

export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

/** Nutrient amounts. A missing key means the value is unknown. */
export type Nutrients = Partial<Record<NutrientKey, number>>;

export type NutrientUnit = 'kcal' | 'g' | 'mg' | 'µg';

export interface NutrientDefinition {
  key: NutrientKey;
  label: string;
  unit: NutrientUnit;
  /** Decimal places used for display. */
  precision: number;
  group: 'energy' | 'macro' | 'carb_detail' | 'fat_detail' | 'mineral' | 'vitamin' | 'other';
  /** Indented sub-row of another nutrient in a nutrition label. */
  parent?: NutrientKey;
  /** Physiologically implausible amount per 100 g; values above this are rejected as bad data. */
  maxPer100: number;
}

export const NUTRIENTS: Record<NutrientKey, NutrientDefinition> = {
  energy_kcal: { key: 'energy_kcal', label: 'Calories', unit: 'kcal', precision: 0, group: 'energy', maxPer100: 900 },
  protein_g: { key: 'protein_g', label: 'Protein', unit: 'g', precision: 1, group: 'macro', maxPer100: 100 },
  carbs_g: { key: 'carbs_g', label: 'Carbohydrates', unit: 'g', precision: 1, group: 'macro', maxPer100: 100 },
  fat_g: { key: 'fat_g', label: 'Fat', unit: 'g', precision: 1, group: 'macro', maxPer100: 100 },
  fiber_g: { key: 'fiber_g', label: 'Fiber', unit: 'g', precision: 1, group: 'carb_detail', parent: 'carbs_g', maxPer100: 100 },
  sugars_g: { key: 'sugars_g', label: 'Sugars', unit: 'g', precision: 1, group: 'carb_detail', parent: 'carbs_g', maxPer100: 100 },
  added_sugars_g: { key: 'added_sugars_g', label: 'Added sugars', unit: 'g', precision: 1, group: 'carb_detail', parent: 'sugars_g', maxPer100: 100 },
  saturated_fat_g: { key: 'saturated_fat_g', label: 'Saturated fat', unit: 'g', precision: 1, group: 'fat_detail', parent: 'fat_g', maxPer100: 100 },
  trans_fat_g: { key: 'trans_fat_g', label: 'Trans fat', unit: 'g', precision: 1, group: 'fat_detail', parent: 'fat_g', maxPer100: 100 },
  monounsaturated_fat_g: { key: 'monounsaturated_fat_g', label: 'Monounsaturated fat', unit: 'g', precision: 1, group: 'fat_detail', parent: 'fat_g', maxPer100: 100 },
  polyunsaturated_fat_g: { key: 'polyunsaturated_fat_g', label: 'Polyunsaturated fat', unit: 'g', precision: 1, group: 'fat_detail', parent: 'fat_g', maxPer100: 100 },
  cholesterol_mg: { key: 'cholesterol_mg', label: 'Cholesterol', unit: 'mg', precision: 0, group: 'other', maxPer100: 3500 },
  sodium_mg: { key: 'sodium_mg', label: 'Sodium', unit: 'mg', precision: 0, group: 'mineral', maxPer100: 40000 },
  potassium_mg: { key: 'potassium_mg', label: 'Potassium', unit: 'mg', precision: 0, group: 'mineral', maxPer100: 20000 },
  calcium_mg: { key: 'calcium_mg', label: 'Calcium', unit: 'mg', precision: 0, group: 'mineral', maxPer100: 10000 },
  iron_mg: { key: 'iron_mg', label: 'Iron', unit: 'mg', precision: 1, group: 'mineral', maxPer100: 1000 },
  magnesium_mg: { key: 'magnesium_mg', label: 'Magnesium', unit: 'mg', precision: 0, group: 'mineral', maxPer100: 5000 },
  zinc_mg: { key: 'zinc_mg', label: 'Zinc', unit: 'mg', precision: 1, group: 'mineral', maxPer100: 1000 },
  vitamin_a_ug: { key: 'vitamin_a_ug', label: 'Vitamin A', unit: 'µg', precision: 0, group: 'vitamin', maxPer100: 100000 },
  vitamin_c_mg: { key: 'vitamin_c_mg', label: 'Vitamin C', unit: 'mg', precision: 1, group: 'vitamin', maxPer100: 5000 },
  vitamin_d_ug: { key: 'vitamin_d_ug', label: 'Vitamin D', unit: 'µg', precision: 1, group: 'vitamin', maxPer100: 1000 },
  vitamin_b12_ug: { key: 'vitamin_b12_ug', label: 'Vitamin B12', unit: 'µg', precision: 1, group: 'vitamin', maxPer100: 10000 },
  caffeine_mg: { key: 'caffeine_mg', label: 'Caffeine', unit: 'mg', precision: 0, group: 'other', maxPer100: 10000 },
  alcohol_g: { key: 'alcohol_g', label: 'Alcohol', unit: 'g', precision: 1, group: 'other', maxPer100: 100 },
};

export const MACRO_KEYS = ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g'] as const satisfies readonly NutrientKey[];

export type FoodSource = 'usda' | 'off' | 'custom' | 'recipe' | 'bundled';
export type BaseUnit = 'g' | 'ml';

export interface ServingOption {
  /** Stable identifier within a food, e.g. "100g", "serving", "portion-3". */
  id: string;
  /** Human readable label, e.g. "1 cup", "1 bar (40 g)". */
  label: string;
  /** Amount of the base unit (grams or millilitres) represented by one serving. */
  amount: number;
}

export interface FoodItem {
  /** Namespaced identifier: "usda:173944", "off:3017620422003", "custom:<uuid>", "recipe:<uuid>". */
  id: string;
  source: FoodSource;
  /** Identifier at the source (FDC id, barcode, row uuid). */
  sourceId: string;
  name: string;
  brand?: string;
  barcode?: string;
  description?: string;
  baseUnit: BaseUnit;
  nutrientsPer100: Nutrients;
  /** Always contains at least the "100 g"/"100 ml" option. */
  servings: ServingOption[];
  defaultServingId: string;
  imageUrl?: string;
  /** Attribution text required by the data licence, when applicable. */
  attribution?: string;
  /** True when the provider supplied incomplete nutrition (e.g. calories missing). */
  isIncomplete?: boolean;
}

export const ATTRIBUTION = {
  usda: 'USDA FoodData Central (public domain)',
  off: 'Open Food Facts contributors (ODbL)',
  bundled: 'Reference values based on USDA FoodData Central (public domain)',
} as const;

export function baseServing(baseUnit: BaseUnit): ServingOption {
  return { id: `100${baseUnit}`, label: `100 ${baseUnit}`, amount: 100 };
}

/** Removes non-finite, negative and implausible values. Returns a new object. */
export function sanitizeNutrients(input: Record<string, unknown>): Nutrients {
  const out: Nutrients = {};
  for (const key of NUTRIENT_KEYS) {
    const raw = input[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue;
    if (raw > NUTRIENTS[key].maxPer100) continue;
    out[key] = raw;
  }
  return out;
}

/** Calories derived from macronutrients using Atwater general factors (4/4/9/7). */
export function energyFromMacros(n: Nutrients): number | undefined {
  if (n.protein_g === undefined && n.carbs_g === undefined && n.fat_g === undefined) return undefined;
  return (n.protein_g ?? 0) * 4 + (n.carbs_g ?? 0) * 4 + (n.fat_g ?? 0) * 9 + (n.alcohol_g ?? 0) * 7;
}

/** Rounds a nutrient value for storage (avoids floating point noise without losing precision). */
export function roundNutrient(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function isFoodItemLike(value: unknown): value is FoodItem {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    (v.baseUnit === 'g' || v.baseUnit === 'ml') &&
    typeof v.nutrientsPer100 === 'object' &&
    Array.isArray(v.servings)
  );
}
