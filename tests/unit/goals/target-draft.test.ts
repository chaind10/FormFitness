import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import { reviewedMedia } from '@/features/exercises/logic/media';
import type { Exercise } from '@/features/exercises/types';
import { estimateForProfile, goalHasPace } from '@/features/goals/logic/estimate-from-profile';
import {
  draftFromTargets,
  macroCalories,
  parseTargetDraft,
  parseWaterField,
  rebalanceMacros,
  waterToField,
  waterUnit,
  withCalories,
  withMacro,
  type TargetDraft,
} from '@/features/goals/logic/target-draft';
import type { NutritionTargets } from '@/features/goals/logic/targets';
import { CustomFoodFormSchema, customFoodFormFrom, parseDecimal, type CustomFoodForm } from '@/features/nutrition/custom-food-form';
import { createDefaultProfile } from '@/features/profile/types';
import { assertDayKey } from '@/utils/dates';

const TARGETS: NutritionTargets = {
  caloriesKcal: 2200,
  proteinG: 150,
  carbsG: 230,
  fatG: 73,
  waterMl: 2500,
  workoutsPerWeek: 3,
  trackCalories: true,
  trackMacros: true,
  trackWater: true,
};

describe('target drafts', () => {
  it('shows stored targets in the person’s units', () => {
    expect(draftFromTargets(TARGETS, 'metric')).toMatchObject({ calories: '2200', water: '2.5', macrosEdited: false });
    expect(draftFromTargets(TARGETS, 'imperial').water).toBe('85');
    expect(waterUnit('imperial')).toBe('fl oz');
    expect(waterToField(null, 'metric')).toBe('');
  });

  it('rebalances macros with the calories until they are edited by hand', () => {
    const draft = draftFromTargets(TARGETS, 'metric');
    const followed = withCalories(draft, '2000', 140);
    expect(macroCalories(followed)).toBeGreaterThan(1950);
    expect(macroCalories(followed)).toBeLessThan(2050);
    const edited = withMacro(followed, 'protein', '180');
    expect(withCalories(edited, '2500', 140).protein).toBe('180');
    expect(rebalanceMacros(edited, 140)).toMatchObject({ protein: '180', macrosEdited: false });
  });

  it('leaves macros alone while the calorie text is unfinished or out of range', () => {
    const draft = draftFromTargets(TARGETS, 'metric');
    for (const text of ['', '2', '999', '6001', 'abc']) {
      expect(withCalories(draft, text, 140)).toMatchObject({ calories: text, protein: '150', carbs: '230', fat: '73' });
    }
  });

  it('caps protein at 40% of energy when rebalancing', () => {
    const draft = { ...draftFromTargets(TARGETS, 'metric'), calories: '1500', protein: '400' };
    expect(Number(rebalanceMacros(draft, null).protein)).toBe(150);
  });

  it('computes energy from macros only when all three are valid', () => {
    expect(macroCalories({ protein: '100', carbs: '200', fat: '50' })).toBe(1650);
    expect(macroCalories({ protein: '', carbs: '200', fat: '50' })).toBeNull();
    expect(macroCalories({ protein: '-1', carbs: '200', fat: '50' })).toBeNull();
  });

  it('reads water targets in either unit, rounded to 10 ml', () => {
    expect(parseWaterField('2,5', 'metric')).toEqual({ value: 2500 });
    expect(parseWaterField('64', 'imperial')).toEqual({ value: 1890 });
    expect(parseWaterField('', 'metric')).toEqual({ value: null });
    expect(parseWaterField('0', 'metric').error).toBeDefined();
    expect(parseWaterField('lots', 'metric').error).toBeDefined();
  });

  it('accepts the limits and explains anything outside them, in the person’s units', () => {
    const base = draftFromTargets(TARGETS, 'metric');
    expect(parseTargetDraft({ ...base, calories: '1000', water: '0.5' }, 'metric').targets).not.toBeNull();
    expect(parseTargetDraft({ ...base, calories: '6000', water: '8' }, 'metric').targets).not.toBeNull();
    expect(parseTargetDraft({ ...base, calories: '999' }, 'metric').errors).toEqual({ calories: 'Calorie target should be between 1,000 and 6,000 kcal.' });
    expect(parseTargetDraft({ ...base, water: '400' }, 'imperial').errors).toEqual({ water: 'Water target should be between 17 and 270 fl oz.' });
    expect(parseTargetDraft({ ...base, protein: 'x', fat: '-5' }, 'metric').errors).toEqual({
      protein: 'Enter protein as a number.',
      fat: 'Enter fat as a number.',
    });
  });

  it('turns a blank tracked value into untracked, so no ring shows a removed target', () => {
    const draft: TargetDraft = { ...draftFromTargets(TARGETS, 'metric'), calories: '', water: ' ' };
    const { targets } = parseTargetDraft(draft, 'metric');
    expect(targets).toMatchObject({ caloriesKcal: null, trackCalories: false, waterMl: null, trackWater: false, trackMacros: true });
  });
});

describe('estimates from a profile', () => {
  const profile = {
    ...createDefaultProfile('11111111-1111-4111-8111-111111111111', '2026-12-16T09:00:00.000Z'),
    dateOfBirth: assertDayKey('1994-03-04'),
    sex: 'female' as const,
    heightCm: 168,
    activityLevel: 'moderate' as const,
    primaryGoal: 'lose_fat' as const,
  };

  it('estimates targets and only offers a pace for goals that use one', () => {
    expect(estimateForProfile(profile, 65, 'gentle', assertDayKey('2026-12-16'))?.targets.caloriesKcal).toBeGreaterThan(1000);
    expect(goalHasPace('lose_fat')).toBe(true);
    expect(goalHasPace('maintain')).toBe(false);
    expect(goalHasPace(null)).toBe(false);
  });

  it('gives no estimate under the minimum age', () => {
    expect(estimateForProfile({ ...profile, dateOfBirth: assertDayKey('2016-01-01') }, 40, 'gentle', assertDayKey('2026-12-16'))).toBeNull();
  });
});

describe('custom food form', () => {
  const form = (patch: Partial<CustomFoodForm> = {}): CustomFoodForm => ({
    ...customFoodFormFrom(null),
    name: 'Protein bar',
    servingLabel: '1 bar',
    servingAmount: '40',
    energyKcal: '200',
    proteinG: '20',
    carbsG: '12',
    fatG: '6',
    ...patch,
  });

  it.each([
    ['', null],
    ['  ', null],
    ['1,5', 1.5],
    ['12.345', 12.345],
    ['.5', 0.5],
    ['5.', 5],
  ])('reads %p as %p', (text, value) => {
    expect(parseDecimal(text)).toBe(value);
  });

  it.each(['1.2345', '-1', '1e3', '12345678', '.', 'abc', '1,2,3', 'Infinity'])('rejects %p', (text) => {
    expect(parseDecimal(text)).toBeNaN();
  });

  it('accepts a complete label and converts kilojoules', () => {
    expect(CustomFoodFormSchema.safeParse(form()).success).toBe(true);
    const kj = CustomFoodFormSchema.safeParse(form({ energyUnit: 'kj', energyKcal: '837' }));
    expect(kj.success && kj.data.energyKcal).toBeCloseTo(200, 0);
  });

  it.each([
    [{ name: ' ' }, 'Give this food a name.'],
    [{ servingAmount: '0' }, 'Serving size must be greater than zero.'],
    [{ energyKcal: '' }, 'Enter calories.'],
    [{ proteinG: '30', carbsG: '30' }, 'Protein, carbs and fat add up to more than the serving weight.'],
    [{ sugarsG: '25' }, 'Sugars cannot be more than total carbohydrates.'],
    [{ saturatedFatG: '7' }, 'Saturated fat cannot be more than total fat.'],
    [{ barcode: '12345' }, 'That barcode is not valid.'],
  ])('explains a problem with %o', (patch, message) => {
    const result = CustomFoodFormSchema.safeParse(form(patch));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(message);
  });

  it('rejects absurdly long text before parsing it', () => {
    expect(CustomFoodFormSchema.safeParse(form({ name: 'x'.repeat(5000) })).success).toBe(false);
  });

  it('round-trips a saved food back into the form', () => {
    const record = {
      id: 'f1',
      name: 'Protein bar',
      brand: null,
      barcode: null,
      baseUnit: 'g' as const,
      nutrientsPer100: { energy_kcal: 500, protein_g: 50 },
      servings: [{ id: 's', label: '1 bar (40 g)', amount: 40 }],
      defaultServingId: 's',
      createdAt: '2026-12-16T09:00:00.000Z',
      updatedAt: '2026-12-16T09:00:00.000Z',
    };
    expect(customFoodFormFrom(record as never)).toMatchObject({ servingLabel: '1 bar', servingAmount: '40', energyKcal: '200', proteinG: '20', carbsG: '' });
    expect(customFoodFormFrom(null, '4006381333931').barcode).toBe('4006381333931');
  });
});

describe('exercise media', () => {
  const exercise = EXERCISE_CATALOG[0]!;
  const withMedia = (media: Exercise['media']): Exercise => ({ ...exercise, media });

  it('shows nothing until a reviewer has signed the media off', () => {
    expect(reviewedMedia(withMedia(null))).toBeNull();
    expect(reviewedMedia(withMedia({ startImage: 'https://cdn.example/a.jpg', endImage: 'https://cdn.example/b.jpg', attribution: 'x', license: 'CC-BY-4.0', reviewedAt: null } as never))).toBeNull();
  });

  it('only shows https images', () => {
    const media = { startImage: 'http://cdn.example/a.jpg', endImage: 'javascript:alert(1)', attribution: 'x', license: 'CC-BY-4.0', reviewedAt: '2026-12-01' };
    expect(reviewedMedia(withMedia(media as never))).toBeNull();
    expect(reviewedMedia(withMedia({ ...media, endImage: 'https://cdn.example/b.jpg' } as never))).toMatchObject({ start: null, end: 'https://cdn.example/b.jpg' });
  });

  it('ships no unreviewed media in the bundled catalog', () => {
    for (const e of EXERCISE_CATALOG) {
      if (e.media) expect(e.media.reviewedAt).toBeTruthy();
    }
  });
});
