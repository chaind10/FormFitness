/**
 * The custom food form works on text, exactly as typed from a nutrition label. On submit the
 * text is converted and validated with the same schema the repository uses, so the rules live in
 * one place.
 */
import type { FoodItem } from '@shared/food-model.ts';
import { z } from 'zod';

import { CustomFoodSchema } from '@/features/nutrition/schemas';
import type { CustomFoodRecord } from '@/features/nutrition/types';

export const KJ_PER_KCAL = 4.184;

export interface CustomFoodForm {
  name: string;
  brand: string;
  barcode: string;
  baseUnit: 'g' | 'ml';
  servingLabel: string;
  servingAmount: string;
  /** Unit the energy was typed in; it is always stored as kcal. */
  energyUnit: 'kcal' | 'kj';
  energyKcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  fiberG: string;
  sugarsG: string;
  saturatedFatG: string;
  sodiumMg: string;
}

export const OPTIONAL_NUTRIENT_FIELDS = ['fiberG', 'sugarsG', 'saturatedFatG', 'sodiumMg'] as const;

/** "" → null, "1,5" → 1.5, anything else that isn't a number → NaN (rejected by the schema). */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d{0,7}(\.\d{0,3})?$/.test(t) || t === '.') return Number.NaN;
  return Number(t);
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formToInput(f: CustomFoodForm) {
  const energy = parseDecimal(f.energyKcal);
  return {
    name: f.name,
    brand: f.brand.trim() ? f.brand : null,
    barcode: f.barcode.trim() ? f.barcode.trim() : null,
    baseUnit: f.baseUnit,
    servingLabel: f.servingLabel,
    servingAmount: parseDecimal(f.servingAmount),
    energyKcal: energy !== null && f.energyUnit === 'kj' ? round(energy / KJ_PER_KCAL, 1) : energy,
    proteinG: parseDecimal(f.proteinG),
    carbsG: parseDecimal(f.carbsG),
    fatG: parseDecimal(f.fatG),
    fiberG: parseDecimal(f.fiberG),
    sugarsG: parseDecimal(f.sugarsG),
    saturatedFatG: parseDecimal(f.saturatedFatG),
    sodiumMg: parseDecimal(f.sodiumMg),
  };
}

const text = z.string().max(400);

export const CustomFoodFormSchema = z
  .object({
    name: text,
    brand: text,
    barcode: text,
    baseUnit: z.enum(['g', 'ml']),
    servingLabel: text,
    servingAmount: text,
    energyUnit: z.enum(['kcal', 'kj']),
    energyKcal: text,
    proteinG: text,
    carbsG: text,
    fatG: text,
    fiberG: text,
    sugarsG: text,
    saturatedFatG: text,
    sodiumMg: text,
  })
  .transform(formToInput)
  .pipe(CustomFoodSchema);

function show(value: number | undefined, decimals = 1): string {
  return value === undefined ? '' : String(round(value, decimals));
}

/** Form values for a new food (optionally with a scanned barcode) or for editing a saved one. */
export function customFoodFormFrom(record: CustomFoodRecord | null, barcode?: string | null): CustomFoodForm {
  if (!record) {
    return {
      name: '',
      brand: '',
      barcode: barcode ?? '',
      baseUnit: 'g',
      servingLabel: '',
      servingAmount: '',
      energyUnit: 'kcal',
      energyKcal: '',
      proteinG: '',
      carbsG: '',
      fatG: '',
      fiberG: '',
      sugarsG: '',
      saturatedFatG: '',
      sodiumMg: '',
    };
  }
  const serving = record.servings.find((s) => s.id === record.defaultServingId) ?? record.servings[0];
  const amount = serving?.amount ?? 100;
  const per = (v: number | undefined) => (v === undefined ? undefined : (v * amount) / 100);
  const n = record.nutrientsPer100;
  // The saved label has the amount appended, e.g. "1 bar (40 g)"; the form edits them separately.
  const suffix = ` (${round(amount, 1)} ${record.baseUnit})`;
  const label = serving?.label.endsWith(suffix) ? serving.label.slice(0, -suffix.length) : (serving?.label ?? '');
  return {
    name: record.name,
    brand: record.brand ?? '',
    barcode: record.barcode ?? '',
    baseUnit: record.baseUnit,
    servingLabel: label,
    servingAmount: show(amount),
    energyUnit: 'kcal',
    energyKcal: show(per(n.energy_kcal), 0),
    proteinG: show(per(n.protein_g)),
    carbsG: show(per(n.carbs_g)),
    fatG: show(per(n.fat_g)),
    fiberG: show(per(n.fiber_g)),
    sugarsG: show(per(n.sugars_g)),
    saturatedFatG: show(per(n.saturated_fat_g)),
    sodiumMg: show(per(n.sodium_mg), 0),
  };
}

const BARCODE_RE = /^\d{6,14}$/;

/**
 * Form values copied from a database food ("Save as custom food"), per the chosen serving, so the
 * person can adjust a food the database has slightly wrong. Text is cut to the form's limits.
 */
export function customFoodFormFromItem(item: FoodItem, servingId?: string | null): CustomFoodForm {
  const serving = item.servings.find((s) => s.id === servingId) ?? item.servings.find((s) => s.id === item.defaultServingId) ?? item.servings[0];
  const amount = serving && Number.isFinite(serving.amount) && serving.amount > 0 ? serving.amount : 100;
  const per = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? undefined : (v * amount) / 100);
  const n = item.nutrientsPer100;
  const suffix = ` (${round(amount, 1)} ${item.baseUnit})`;
  const rawLabel = serving?.label ?? `${round(amount, 1)} ${item.baseUnit}`;
  const label = rawLabel.endsWith(suffix) ? rawLabel.slice(0, -suffix.length) : rawLabel;
  return {
    name: item.name.trim().slice(0, 120),
    brand: (item.brand ?? '').trim().slice(0, 80),
    barcode: item.barcode && BARCODE_RE.test(item.barcode) ? item.barcode : '',
    baseUnit: item.baseUnit,
    servingLabel: label.trim().slice(0, 60),
    servingAmount: show(amount),
    energyUnit: 'kcal',
    energyKcal: show(per(n.energy_kcal), 0),
    proteinG: show(per(n.protein_g)),
    carbsG: show(per(n.carbs_g)),
    fatG: show(per(n.fat_g)),
    fiberG: show(per(n.fiber_g)),
    sugarsG: show(per(n.sugars_g)),
    saturatedFatG: show(per(n.saturated_fat_g)),
    sodiumMg: show(per(n.sodium_mg), 0),
  };
}
