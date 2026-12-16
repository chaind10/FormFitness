import { normalizeBarcode } from '@shared/gtin.ts';
import { energyFromMacros, NUTRIENTS, type Nutrients } from '@shared/food-model.ts';
import { z } from 'zod';

const optionalAmount = (max: number, label: string) =>
  z
    .number({ error: `${label} must be a number.` })
    .min(0, `${label} cannot be negative.`)
    .max(max, `${label} looks too high.`)
    .nullable();

/**
 * Custom food form. Users type values from a nutrition label *per serving*; they are converted to
 * per-100 values on save.
 */
export const CustomFoodSchema = z
  .object({
    name: z.string().trim().min(1, 'Give this food a name.').max(120, 'Use 120 characters or fewer.'),
    brand: z.string().trim().max(80, 'Use 80 characters or fewer.').nullable(),
    barcode: z
      .string()
      .trim()
      .nullable()
      .refine((v) => v === null || v === '' || normalizeBarcode(v) !== null, 'That barcode is not valid.'),
    baseUnit: z.enum(['g', 'ml']),
    servingLabel: z.string().trim().min(1, 'Describe the serving, e.g. "1 bar".').max(60),
    servingAmount: z
      .number({ error: 'Enter the serving size.' })
      .gt(0, 'Serving size must be greater than zero.')
      .max(5000, 'Serving size must be 5,000 or less.'),
    energyKcal: z.number({ error: 'Enter calories.' }).min(0, 'Calories cannot be negative.').max(5000, 'Calories look too high.'),
    proteinG: optionalAmount(1000, 'Protein'),
    carbsG: optionalAmount(1000, 'Carbohydrates'),
    fatG: optionalAmount(1000, 'Fat'),
    fiberG: optionalAmount(1000, 'Fiber'),
    sugarsG: optionalAmount(1000, 'Sugars'),
    saturatedFatG: optionalAmount(1000, 'Saturated fat'),
    sodiumMg: optionalAmount(100_000, 'Sodium'),
  })
  .superRefine((v, ctx) => {
    if (v.baseUnit === 'g') {
      const macros = (v.proteinG ?? 0) + (v.carbsG ?? 0) + (v.fatG ?? 0);
      if (macros > v.servingAmount * 1.01) {
        ctx.addIssue({ code: 'custom', path: ['servingAmount'], message: 'Protein, carbs and fat add up to more than the serving weight.' });
      }
    }
    if (v.sugarsG !== null && v.carbsG !== null && v.sugarsG > v.carbsG + 0.1) {
      ctx.addIssue({ code: 'custom', path: ['sugarsG'], message: 'Sugars cannot be more than total carbohydrates.' });
    }
    if (v.saturatedFatG !== null && v.fatG !== null && v.saturatedFatG > v.fatG + 0.1) {
      ctx.addIssue({ code: 'custom', path: ['saturatedFatG'], message: 'Saturated fat cannot be more than total fat.' });
    }
    // Physically impossible densities usually mean the serving size was typed wrong
    // (pure fat has about 900 kcal per 100 g).
    const per100 = 100 / v.servingAmount;
    const checks: Array<[keyof typeof NUTRIENTS, number | null, string]> = [
      ['energy_kcal', v.energyKcal, 'energyKcal'],
      ['protein_g', v.proteinG, 'proteinG'],
      ['carbs_g', v.carbsG, 'carbsG'],
      ['fat_g', v.fatG, 'fatG'],
      ['fiber_g', v.fiberG, 'fiberG'],
      ['sugars_g', v.sugarsG, 'sugarsG'],
      ['saturated_fat_g', v.saturatedFatG, 'saturatedFatG'],
      ['sodium_mg', v.sodiumMg, 'sodiumMg'],
    ];
    for (const [key, value, path] of checks) {
      if (value !== null && value * per100 > NUTRIENTS[key].maxPer100 * 1.02) {
        ctx.addIssue({
          code: 'custom',
          path: [path],
          message: `${NUTRIENTS[key].label} is too high for a ${v.servingAmount} ${v.baseUnit} serving. Check the serving size.`,
        });
        break;
      }
    }
  });

export type CustomFoodInput = z.infer<typeof CustomFoodSchema>;

export function customFoodToPer100(input: CustomFoodInput): Nutrients {
  const factor = 100 / input.servingAmount;
  const out: Nutrients = { energy_kcal: Math.round(input.energyKcal * factor * 1000) / 1000 };
  const pairs: Array<[keyof Nutrients, number | null]> = [
    ['protein_g', input.proteinG],
    ['carbs_g', input.carbsG],
    ['fat_g', input.fatG],
    ['fiber_g', input.fiberG],
    ['sugars_g', input.sugarsG],
    ['saturated_fat_g', input.saturatedFatG],
    ['sodium_mg', input.sodiumMg],
  ];
  for (const [key, value] of pairs) {
    if (value !== null) out[key] = Math.round(value * factor * 1000) / 1000;
  }
  return out;
}

/**
 * Non-blocking check that the calories on a label roughly match the macronutrients
 * (labels round values, so a tolerance of 20% or 20 kcal applies).
 */
export function energyMismatchWarning(input: Pick<CustomFoodInput, 'energyKcal' | 'proteinG' | 'carbsG' | 'fatG'>): string | null {
  if (input.proteinG === null || input.carbsG === null || input.fatG === null) return null;
  const derived = energyFromMacros({ protein_g: input.proteinG, carbs_g: input.carbsG, fat_g: input.fatG }) ?? 0;
  const diff = Math.abs(derived - input.energyKcal);
  if (diff > Math.max(20, input.energyKcal * 0.2)) {
    return `Calories from protein, carbs and fat add up to about ${Math.round(derived)} kcal. Double-check the label.`;
  }
  return null;
}

export const QuantitySchema = z
  .number({ error: 'Enter an amount.' })
  .gt(0, 'Enter an amount greater than zero.')
  .max(100, 'Enter 100 servings or fewer.');

export const WaterAmountSchema = z
  .number({ error: 'Enter an amount.' })
  .int('Use whole millilitres.')
  .min(1, 'Enter an amount greater than zero.')
  .max(5000, 'Log up to 5 L at a time.');

export const RecipeSchema = z.object({
  name: z.string().trim().min(1, 'Name your recipe.').max(120),
  servings: z.number().int('Servings must be a whole number.').min(1, 'At least 1 serving.').max(100, 'Up to 100 servings.'),
  cookedWeightG: z.number().gt(0).max(50_000).nullable(),
  instructions: z.string().max(5000).nullable(),
});
