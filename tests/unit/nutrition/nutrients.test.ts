import {
  computeEntry,
  computeRecipeNutrition,
  macroEnergySplit,
  recipeAsFood,
  scaleNutrients,
  snapshotFood,
  summarizeDay,
  sumNutrients,
  validateQuantity,
} from '@/features/nutrition/logic/nutrients';
import { CustomFoodSchema, customFoodToPer100, energyMismatchWarning, WaterAmountSchema } from '@/features/nutrition/schemas';
import type { DiaryEntry, Recipe } from '@/features/nutrition/types';
import { assertDayKey } from '@/utils/dates';

import { foodSnapshot } from '../../helpers/factories';

describe('scaleNutrients', () => {
  it('scales per-100 values and keeps unknowns unknown', () => {
    expect(scaleNutrients({ energy_kcal: 165, protein_g: 31 }, 150)).toEqual({ energy_kcal: 247.5, protein_g: 46.5 });
    expect(scaleNutrients({ energy_kcal: 100 }, 0)).toEqual({ energy_kcal: 0 });
  });

  it('rejects invalid amounts', () => {
    expect(() => scaleNutrients({}, -1)).toThrow();
    expect(() => scaleNutrients({}, Number.NaN)).toThrow();
  });
});

describe('sumNutrients', () => {
  it('sums and reports which entries were missing a nutrient', () => {
    const result = sumNutrients([{ energy_kcal: 100, fiber_g: 3 }, { energy_kcal: 250.5 }, { energy_kcal: 0.1 }]);
    expect(result.totals).toEqual({ energy_kcal: 350.6, fiber_g: 3 });
    expect(result.missing).toEqual({ fiber_g: 2 });
    expect(result.count).toBe(3);
  });

  it('avoids floating point noise across many entries', () => {
    const result = sumNutrients(Array.from({ length: 10 }, () => ({ protein_g: 0.1 })));
    expect(result.totals.protein_g).toBe(1);
  });

  it('handles empty input', () => {
    expect(sumNutrients([])).toEqual({ totals: {}, missing: {}, count: 0 });
  });
});

describe('entries', () => {
  it('computes entry nutrients from servings', () => {
    const food = foodSnapshot({ servingAmount: 120, servingLabel: '1 breast (120 g)' });
    expect(computeEntry(food, 1.5)).toEqual({ amount: 180, nutrients: { energy_kcal: 297, protein_g: 55.8, carbs_g: 0, fat_g: 6.48 } });
  });

  it.each([
    [0, 'greater than zero'],
    [-1, 'greater than zero'],
    [Number.NaN, 'greater than zero'],
    [101, '100 servings'],
  ])('rejects quantity %p', (q, message) => {
    expect(validateQuantity(q, 100)).toMatch(message);
  });

  it('rejects absurd totals and invalid servings', () => {
    expect(validateQuantity(60, 500)).toMatch(/too large/);
    expect(validateQuantity(1, 0)).toMatch(/serving size/);
    expect(() => computeEntry(foodSnapshot(), 0)).toThrow();
  });

  it('snapshots foods so later edits do not change history', () => {
    const food = {
      id: 'custom:1',
      source: 'custom' as const,
      sourceId: '1',
      name: 'Granola',
      baseUnit: 'g' as const,
      nutrientsPer100: { energy_kcal: 450 },
      servings: [{ id: '100g', label: '100 g', amount: 100 }],
      defaultServingId: '100g',
    };
    const snap = snapshotFood(food, food.servings[0]!);
    food.nutrientsPer100.energy_kcal = 999;
    expect(snap.nutrientsPer100.energy_kcal).toBe(450);
  });
});

describe('summarizeDay', () => {
  const entry = (mealKey: string, kcal: number): DiaryEntry => ({
    id: `${mealKey}-${kcal}`,
    dayKey: assertDayKey('2026-12-16'),
    mealKey,
    food: foodSnapshot(),
    quantity: 1,
    amount: 100,
    nutrients: { energy_kcal: kcal, protein_g: kcal / 10 },
    position: 0,
    createdAt: '',
    updatedAt: '',
  });

  it('totals per meal and per day, including meals no longer configured', () => {
    const s = summarizeDay([entry('breakfast', 400), entry('lunch', 600), entry('lunch', 100), entry('brunch', 50)], ['breakfast', 'lunch', 'dinner']);
    expect(s.totals.totals.energy_kcal).toBe(1150);
    expect(s.byMeal.lunch!.totals.energy_kcal).toBe(700);
    expect(s.byMeal.dinner!.count).toBe(0);
    expect(s.byMeal.brunch!.totals.energy_kcal).toBe(50);
  });
});

describe('macroEnergySplit', () => {
  it('splits energy by macronutrient', () => {
    const split = macroEnergySplit({ protein_g: 25, carbs_g: 50, fat_g: 11.1111 })!;
    expect(split.protein + split.carbs + split.fat).toBeCloseTo(1);
    expect(split.carbs).toBeCloseTo(0.5, 2);
    expect(macroEnergySplit({})).toBeNull();
  });
});

describe('recipes', () => {
  const recipe: Recipe = {
    id: 'r1',
    name: 'Chicken rice bowl',
    servings: 2,
    cookedWeightG: null,
    instructions: null,
    createdAt: '',
    updatedAt: '',
    ingredients: [
      { id: 'i1', food: foodSnapshot(), quantity: 2, amount: 200 },
      {
        id: 'i2',
        food: foodSnapshot({ foodId: 'rice', name: 'Rice, cooked', nutrientsPer100: { energy_kcal: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fiber_g: 0.4 } }),
        quantity: 3,
        amount: 300,
      },
    ],
  };

  it('computes totals, per serving and per 100 g', () => {
    const n = computeRecipeNutrition(recipe);
    expect(n.totals.energy_kcal).toBe(330 + 390);
    expect(n.perServing.energy_kcal).toBe(360);
    expect(n.rawWeight).toBe(500);
    expect(n.per100.energy_kcal).toBe(144);
    expect(n.servingAmount).toBe(250);
  });

  it('uses the cooked weight when provided', () => {
    const n = computeRecipeNutrition({ ...recipe, cookedWeightG: 400 });
    expect(n.per100.energy_kcal).toBe(180);
    expect(n.servingAmount).toBe(200);
  });

  it('exposes a recipe as a loggable food', () => {
    const food = recipeAsFood(recipe);
    expect(food.id).toBe('recipe:r1');
    expect(food.servings[0]).toEqual({ id: 'serving', label: '1 serving (250 g)', amount: 250 });
  });

  it('rejects invalid recipes', () => {
    expect(() => computeRecipeNutrition({ ...recipe, servings: 0 })).toThrow();
    expect(() => computeRecipeNutrition({ ...recipe, servings: 1.5 })).toThrow();
    expect(() => computeRecipeNutrition({ ...recipe, ingredients: [] })).toThrow(/ingredient/);
    expect(() => computeRecipeNutrition({ ...recipe, cookedWeightG: 0 })).toThrow(/Cooked weight/);
    expect(() => computeRecipeNutrition({ ...recipe, ingredients: [{ ...recipe.ingredients[0]!, amount: 0 }] })).toThrow(/weight/);
  });
});

describe('custom food schema', () => {
  const valid = {
    name: 'Protein bar',
    brand: 'Acme',
    barcode: '036000291452',
    baseUnit: 'g' as const,
    servingLabel: '1 bar',
    servingAmount: 60,
    energyKcal: 240,
    proteinG: 20,
    carbsG: 22,
    fatG: 8,
    fiberG: 5,
    sugarsG: 3,
    saturatedFatG: 3,
    sodiumMg: 200,
  };

  it('accepts a valid label and converts to per-100', () => {
    const parsed = CustomFoodSchema.parse(valid);
    expect(customFoodToPer100(parsed)).toMatchObject({ energy_kcal: 400, protein_g: 33.333, sodium_mg: 333.333 });
  });

  it.each([
    ['empty name', { name: '   ' }],
    ['negative calories', { energyKcal: -5 }],
    ['zero serving', { servingAmount: 0 }],
    ['macros heavier than the serving', { proteinG: 50, carbsG: 50, fatG: 50 }],
    ['sugars above carbs', { sugarsG: 30 }],
    ['saturated above total fat', { saturatedFatG: 9 }],
    ['invalid barcode', { barcode: '123456789013' }],
    ['huge name', { name: 'x'.repeat(121) }],
  ])('rejects %s', (_label, patch) => {
    expect(CustomFoodSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });

  it('allows liquids heavier than their volume and missing optional values', () => {
    expect(CustomFoodSchema.safeParse({ ...valid, baseUnit: 'ml', proteinG: null, barcode: null }).success).toBe(true);
  });

  it('warns (without blocking) when calories and macros disagree', () => {
    expect(energyMismatchWarning({ energyKcal: 240, proteinG: 20, carbsG: 22, fatG: 8 })).toBeNull();
    expect(energyMismatchWarning({ energyKcal: 100, proteinG: 20, carbsG: 22, fatG: 8 })).toMatch(/about 240 kcal/);
    expect(energyMismatchWarning({ energyKcal: 100, proteinG: null, carbsG: 22, fatG: 8 })).toBeNull();
  });

  it('validates water amounts', () => {
    expect(WaterAmountSchema.safeParse(250).success).toBe(true);
    expect(WaterAmountSchema.safeParse(0).success).toBe(false);
    expect(WaterAmountSchema.safeParse(250.5).success).toBe(false);
    expect(WaterAmountSchema.safeParse(6000).success).toBe(false);
  });
});
