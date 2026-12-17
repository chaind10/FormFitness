/**
 * The day's nutrients beyond calories and macros, for "View micronutrients".
 *
 * Totals only count foods that list a nutrient, and many foods (packaged foods especially) list
 * few. Each row says how many of the day's foods it is based on, so a low number is read as
 * "not listed" rather than "not eaten".
 */
import { NUTRIENTS, type NutrientKey } from '@shared/food-model.ts';

import type { NutrientTotals } from '@/features/nutrition/logic/nutrients';

/**
 * Reference amounts printed on US nutrition labels (FDA Daily Values for adults and children 4
 * years and older, 21 CFR 101.9). They are label references, not personal targets.
 */
export const LABEL_DAILY_VALUES: Partial<Record<NutrientKey, number>> = {
  fiber_g: 28,
  added_sugars_g: 50,
  saturated_fat_g: 20,
  cholesterol_mg: 300,
  sodium_mg: 2300,
  potassium_mg: 4700,
  calcium_mg: 1300,
  iron_mg: 18,
  magnesium_mg: 420,
  zinc_mg: 11,
  vitamin_a_ug: 900,
  vitamin_c_mg: 90,
  vitamin_d_ug: 20,
  vitamin_b12_ug: 2.4,
};

const SECTIONS: readonly { title: string; keys: readonly NutrientKey[] }[] = [
  { title: 'Carbohydrate details', keys: ['fiber_g', 'sugars_g', 'added_sugars_g'] },
  { title: 'Fat details', keys: ['saturated_fat_g', 'trans_fat_g', 'monounsaturated_fat_g', 'polyunsaturated_fat_g', 'cholesterol_mg'] },
  { title: 'Minerals', keys: ['sodium_mg', 'potassium_mg', 'calcium_mg', 'iron_mg', 'magnesium_mg', 'zinc_mg'] },
  { title: 'Vitamins', keys: ['vitamin_a_ug', 'vitamin_c_mg', 'vitamin_d_ug', 'vitamin_b12_ug'] },
  { title: 'Other', keys: ['caffeine_mg', 'alcohol_g'] },
];

export interface MicronutrientRow {
  key: NutrientKey;
  label: string;
  /** Total from the foods that list it; null when none of the day's foods do. */
  value: number | null;
  /** Percent of the label Daily Value, when the nutrient has one. */
  percentDailyValue: number | null;
  /** How many of the day's foods list this nutrient. */
  listedBy: number;
  /** How many foods were logged that day. */
  foods: number;
}

export interface MicronutrientSection {
  title: string;
  rows: MicronutrientRow[];
}

export function micronutrientSections(totals: NutrientTotals): MicronutrientSection[] {
  return SECTIONS.map((section) => ({
    title: section.title,
    rows: section.keys.map((key) => {
      const raw = totals.totals[key];
      const value = raw !== undefined && Number.isFinite(raw) ? raw : null;
      const dv = LABEL_DAILY_VALUES[key];
      return {
        key,
        label: NUTRIENTS[key].label,
        value,
        percentDailyValue: value !== null && dv ? Math.round((value / dv) * 100) : null,
        listedBy: value === null ? 0 : Math.max(0, totals.count - (totals.missing[key] ?? 0)),
        foods: totals.count,
      };
    }),
  }));
}

/** "Listed by 3 of 5 foods", or null when every food lists it. */
export function coverageNote(row: Pick<MicronutrientRow, 'listedBy' | 'foods'>): string | null {
  if (row.foods === 0 || row.listedBy >= row.foods) return null;
  if (row.listedBy === 0) return row.foods === 1 ? "This food doesn't list it" : 'None of these foods list it';
  return `Listed by ${row.listedBy} of ${row.foods} foods`;
}
