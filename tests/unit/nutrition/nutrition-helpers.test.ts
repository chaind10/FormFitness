import type { FoodItem } from '@shared/food-model.ts';

import {
  clampDiaryDay,
  isDiaryDayInRange,
  MAX_FUTURE_DIARY_DAYS,
  MAX_PAST_DIARY_DAYS,
  parseDiaryDay,
  parseMealKey,
  parseMealParam,
  parseQuantityParam,
} from '@/features/nutrition/diary-target';
import { referenceFood, sanitizeFoodItem, searchReferenceFoods } from '@/features/nutrition/food-search';
import { allergenHints } from '@/features/nutrition/logic/allergens';
import { choiceFromItem, choiceFromSnapshot, dedupeChoiceLists, matchesWords, queryWords, snapshotToItem } from '@/features/nutrition/logic/food-list';
import { mealForTime, mealName } from '@/features/nutrition/logic/meals';
import { MAX_ENTRY_AMOUNT } from '@/features/nutrition/logic/nutrients';
import { amountUnitsFor, defaultAmountUnit, GRAMS_PER_OZ, maxAmountIn, portionFromAmount, portionFromServings, servingForAmount } from '@/features/nutrition/logic/portion';
import { addIngredient, emptyRecipeDraft, recipePreview, removeIngredient, sameRecipeDraft, setIngredientQuantity } from '@/features/nutrition/logic/recipe-draft';
import { NUTRITION_LIMITS } from '@/features/nutrition/repository';
import { DEFAULT_MEAL_SLOTS } from '@/features/profile/types';
import { addDays, assertDayKey } from '@/utils/dates';

import { foodSnapshot } from '../../helpers/factories';

const TODAY = assertDayKey('2026-12-16');

const remoteFood = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'off:3017620422003',
  source: 'off',
  sourceId: '3017620422003',
  name: 'Hazelnut spread',
  brand: 'Example',
  baseUnit: 'g',
  nutrientsPer100: { energy_kcal: 539, protein_g: 6.3, fat_g: 30.9 },
  servings: [{ id: '15g', label: '1 tbsp (15 g)', amount: 15 }],
  defaultServingId: '15g',
  ...extra,
});

describe('sanitizeFoodItem', () => {
  it('keeps a well-formed food', () => {
    const item = sanitizeFoodItem(remoteFood({ imageUrl: 'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_en.jpg' }));
    expect(item).toMatchObject({ id: 'off:3017620422003', name: 'Hazelnut spread', brand: 'Example', defaultServingId: '15g' });
    expect(item?.imageUrl).toMatch(/^https:\/\/images\.openfoodfacts\.org\//);
  });

  it.each([null, undefined, 'food', 42, [], {}, { id: 'off:1', name: 'x' }])('rejects the non-food %p', (value) => {
    expect(sanitizeFoodItem(value)).toBeNull();
  });

  it.each(['../../etc/passwd', 'off:', 'off:abc def', 'evil:123', 'off:' + '1'.repeat(65), 'OFF:123', ' off:1', 'off:1;drop table'])('rejects the id %p', (id) => {
    expect(sanitizeFoodItem(remoteFood({ id }))).toBeNull();
  });

  it('removes hidden characters, trims and caps long text', () => {
    const item = sanitizeFoodItem(remoteFood({ name: '\u202e  Spread\u200b  ', brand: 'B'.repeat(500), attribution: '\u0000' }));
    expect(item?.name).toBe('Spread');
    expect(item?.brand).toHaveLength(120);
    expect(item?.attribution).toBeUndefined();
  });

  it('rejects a food whose name is empty once cleaned', () => {
    expect(sanitizeFoodItem(remoteFood({ name: '\u200b \u202e' }))).toBeNull();
  });

  it.each([
    'http://images.openfoodfacts.org/a.jpg',
    'https://evil.example/pixel.gif',
    'https://images.openfoodfacts.org.evil.example/a.jpg',
    'https://user@evil.example/a.jpg',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    42,
  ])('drops the image %p', (imageUrl) => {
    expect(sanitizeFoodItem(remoteFood({ imageUrl }))?.imageUrl).toBeUndefined();
  });

  it('drops impossible servings and always leaves a usable one', () => {
    const item = sanitizeFoodItem(
      remoteFood({
        servings: [
          { id: 'neg', label: 'Negative', amount: -5 },
          { id: 'zero', label: 'Zero', amount: 0 },
          { id: 'nan', label: 'NaN', amount: Number.NaN },
          { id: 'huge', label: 'Huge', amount: 1e9 },
          { id: 'x'.repeat(41), label: 'Long id', amount: 10 },
          { id: 'blank', label: '\u200b', amount: 10 },
          'not an object',
        ],
        defaultServingId: 'huge',
      }),
    );
    expect(item?.servings).toEqual([{ id: '100g', label: '100 g', amount: 100 }]);
    expect(item?.defaultServingId).toBe('100g');
  });

  it('caps the number of servings', () => {
    const servings = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, label: `${i + 1} g`, amount: i + 1 }));
    expect(sanitizeFoodItem(remoteFood({ servings }))?.servings).toHaveLength(20);
  });

  it('marks a food without energy as incomplete and drops invalid nutrient values', () => {
    const item = sanitizeFoodItem(remoteFood({ nutrientsPer100: { energy_kcal: -1, protein_g: 'lots', fat_g: 1e12 } }));
    expect(item?.isIncomplete).toBe(true);
    expect(item?.nutrientsPer100.energy_kcal).toBeUndefined();
  });
});

describe('bundled foods', () => {
  it('finds foods by every word, best match first', () => {
    const results = searchReferenceFoods('chicken breast');
    expect(results[0]?.id).toBe('bundled:chicken-breast');
    expect(searchReferenceFoods('  ')).toEqual([]);
    expect(searchReferenceFoods('zzzz-not-a-food')).toEqual([]);
    expect(searchReferenceFoods('e', 3).length).toBeLessThanOrEqual(3);
  });

  it('copes with hostile or huge queries', () => {
    expect(() => searchReferenceFoods('.*'.repeat(10_000))).not.toThrow();
    expect(() => searchReferenceFoods('(((((')).not.toThrow();
  });

  it('only returns known ids', () => {
    expect(referenceFood('bundled:egg')?.name).toBe('Egg, whole');
    expect(referenceFood('bundled:nope')).toBeNull();
  });

  it('every bundled food is valid by the same rules as network data', () => {
    for (const food of searchReferenceFoods('a', 1000).concat(searchReferenceFoods('e', 1000))) {
      expect(sanitizeFoodItem(food)).not.toBeNull();
    }
  });
});

describe('diary links', () => {
  it('accepts days within the diary range and falls back to today otherwise', () => {
    expect(parseDiaryDay('2026-12-01', TODAY)).toBe('2026-12-01');
    expect(parseDiaryDay(addDays(TODAY, MAX_FUTURE_DIARY_DAYS), TODAY)).toBe(addDays(TODAY, MAX_FUTURE_DIARY_DAYS));
    expect(parseDiaryDay(addDays(TODAY, MAX_FUTURE_DIARY_DAYS + 1), TODAY)).toBe(TODAY);
    expect(parseDiaryDay(addDays(TODAY, -MAX_PAST_DIARY_DAYS), TODAY)).toBe(addDays(TODAY, -MAX_PAST_DIARY_DAYS));
    expect(parseDiaryDay(addDays(TODAY, -MAX_PAST_DIARY_DAYS - 1), TODAY)).toBe(TODAY);
    for (const bad of ['2026-02-30', 'today', '', null, undefined, ['2026-12-01'], 20261201, '2026-12-01; drop']) {
      expect(parseDiaryDay(bad, TODAY)).toBe(TODAY);
    }
    expect(isDiaryDayInRange(TODAY, TODAY)).toBe(true);
  });

  it('clamps a day into the diary range', () => {
    expect(clampDiaryDay(assertDayKey('2099-01-01'), TODAY)).toBe(addDays(TODAY, MAX_FUTURE_DIARY_DAYS));
    expect(clampDiaryDay(assertDayKey('1900-01-01'), TODAY)).toBe(addDays(TODAY, -MAX_PAST_DIARY_DAYS));
    expect(clampDiaryDay(TODAY, TODAY)).toBe(TODAY);
  });

  it('only accepts a meal the person has', () => {
    const noon = new Date(2026, 11, 16, 12, 0);
    expect(parseMealKey('dinner', DEFAULT_MEAL_SLOTS, noon)).toBe('dinner');
    for (const bad of ['brunch', '', null, 7, '__proto__', 'constructor', 'toString']) {
      expect(parseMealKey(bad, DEFAULT_MEAL_SLOTS, noon)).toBe('lunch');
    }
  });

  it('opens a well-formed meal from a link, even one the person has since removed', () => {
    const noon = new Date(2026, 11, 16, 12, 0);
    expect(parseMealParam('dinner', DEFAULT_MEAL_SLOTS, noon)).toBe('dinner');
    expect(parseMealParam('second_breakfast', DEFAULT_MEAL_SLOTS, noon)).toBe('second_breakfast');
    expect(parseMealParam('a'.repeat(40), DEFAULT_MEAL_SLOTS, noon)).toBe('a'.repeat(40));
  });

  it('falls back to the meal for the time of day for a malformed meal link', () => {
    const noon = new Date(2026, 11, 16, 12, 0);
    for (const bad of ['', 'Dinner', '../dinner', 'din ner', 'a'.repeat(41), 'dinner;drop', '%2e%2e', null, undefined, 7, ['dinner']]) {
      expect(parseMealParam(bad, DEFAULT_MEAL_SLOTS, noon)).toBe('lunch');
    }
  });

  it.each([
    ['1', 1],
    ['0.5', 0.5],
    ['2.125', 2.125],
    ['100', 100],
  ])('accepts the quantity %p', (text, value) => {
    expect(parseQuantityParam(text)).toBe(value);
  });

  it.each(['0', '0.0', '100.001', '101', '-1', '1e2', '1.', '.5', '1,5', 'NaN', 'Infinity', '', ' 1', '1 ', '0x10', '1.2345', 5, null])(
    'rejects the quantity %p',
    (value) => {
      expect(parseQuantityParam(value)).toBeNull();
    },
  );
});

describe('meals', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m);

  it.each([
    [5, 0, 'breakfast'],
    [10, 29, 'breakfast'],
    [10, 30, 'lunch'],
    [14, 59, 'lunch'],
    [15, 0, 'snacks'],
    [17, 0, 'dinner'],
    [21, 29, 'dinner'],
    [21, 30, 'snacks'],
    [0, 0, 'breakfast'],
  ])('suggests the meal for %i:%i', (h, m, meal) => {
    expect(mealForTime(DEFAULT_MEAL_SLOTS, at(h, m))).toBe(meal);
  });

  it('falls back to the first meal, or snacks with no meals at all', () => {
    expect(mealForTime([{ key: 'fuel', name: 'Fuel' }], at(12))).toBe('fuel');
    expect(mealForTime([], at(12))).toBe('snacks');
  });

  it('names meals, including ones that were removed', () => {
    expect(mealName(DEFAULT_MEAL_SLOTS, 'lunch')).toBe('Lunch');
    expect(mealName(DEFAULT_MEAL_SLOTS, 'pre_workout')).toBe('Pre workout');
  });
});

describe('portions', () => {
  it('offers metric and imperial units for weight and volume', () => {
    expect(amountUnitsFor('g').map((u) => u.key)).toEqual(['g', 'oz']);
    expect(amountUnitsFor('ml').map((u) => u.key)).toEqual(['ml', 'floz']);
    expect(defaultAmountUnit('g', 'imperial').key).toBe('oz');
    expect(defaultAmountUnit('ml', 'metric').key).toBe('ml');
  });

  it('builds a serving for an exact amount', () => {
    const [grams, ounces] = amountUnitsFor('g');
    expect(servingForAmount(150, grams!, 'g')).toEqual({ id: 'amount', label: '150 g', amount: 150 });
    expect(servingForAmount(5, ounces!, 'g')).toEqual({ id: 'amount', label: '5 oz (142 g)', amount: expect.closeTo(5 * GRAMS_PER_OZ, 1) });
  });

  it('never lets an amount past the per-entry limit through', () => {
    for (const unit of [...amountUnitsFor('g'), ...amountUnitsFor('ml')]) {
      const max = maxAmountIn(unit);
      expect(max * unit.toBase).toBeLessThanOrEqual(MAX_ENTRY_AMOUNT);
      expect(portionFromAmount(max, unit, unit.key === 'g' || unit.key === 'oz' ? 'g' : 'ml').ok).toBe(true);
    }
    const [grams] = amountUnitsFor('g');
    expect(portionFromAmount(MAX_ENTRY_AMOUNT + 0.1, grams!, 'g')).toEqual({ ok: false, problem: 'That amount is too large for one entry.' });
  });

  it.each([
    [null, 'Enter an amount in g.'],
    [0, 'Enter an amount greater than zero.'],
    [-5, 'Enter an amount greater than zero.'],
    [Number.NaN, 'Enter an amount greater than zero.'],
    [Number.POSITIVE_INFINITY, 'Enter an amount greater than zero.'],
    [0.000001, 'That amount is too small to log.'],
  ])('explains why %p grams can’t be logged', (value, problem) => {
    const [grams] = amountUnitsFor('g');
    expect(portionFromAmount(value, grams!, 'g')).toEqual({ ok: false, problem });
  });

  it('checks servings and quantities', () => {
    const serving = { id: 's', label: '1 cup', amount: 240 };
    expect(portionFromServings(undefined, 1)).toEqual({ ok: false, problem: 'Choose a serving size.' });
    expect(portionFromServings(serving, null)).toEqual({ ok: false, problem: 'Enter how many servings.' });
    expect(portionFromServings(serving, 2)).toEqual({ ok: true, serving, quantity: 2 });
    expect(portionFromServings(serving, 0)).toMatchObject({ ok: false });
    expect(portionFromServings(serving, 101)).toEqual({ ok: false, problem: 'Enter 100 servings or fewer.' });
    expect(portionFromServings(serving, 42)).toEqual({ ok: false, problem: 'That amount is too large for one entry.' });
  });
});

describe('allergen hints', () => {
  it('points out likely allergens by name, only for the person’s allergies', () => {
    expect(allergenHints({ name: 'Peanut butter cups' }, ['peanuts', 'milk'])).toEqual(['peanuts', 'milk']);
    expect(allergenHints({ name: 'Peanut butter cups' }, [])).toEqual([]);
    expect(allergenHints({ name: 'Grilled salmon', brand: null }, ['shellfish'])).toEqual([]);
    expect(allergenHints({ name: 'Bar', brand: 'Almond Co' }, ['tree_nuts'])).toEqual(['tree_nuts']);
  });

  it('does not confuse eggplant with eggs, and still catches egg dishes', () => {
    expect(allergenHints({ name: 'Grilled eggplant' }, ['eggs'])).toEqual([]);
    expect(allergenHints({ name: 'Egg noodles' }, ['eggs', 'wheat'])).toEqual(['eggs', 'wheat']);
    expect(allergenHints({ name: 'Spanish omelette' }, ['eggs'])).toEqual(['eggs']);
  });

  it('is case-insensitive and survives very long names', () => {
    expect(allergenHints({ name: 'TAHINI' }, ['sesame'])).toEqual(['sesame']);
    expect(allergenHints({ name: 'x'.repeat(100_000) }, ['milk', 'fish'])).toEqual([]);
  });
});

describe('food lists', () => {
  const item = sanitizeFoodItem(remoteFood()) as FoodItem;

  it('builds one-tap choices from foods and saved snapshots', () => {
    const choice = choiceFromItem(item, 'search');
    expect(choice).toMatchObject({ key: 'search:off:3017620422003', title: 'Hazelnut spread', quantity: 1, incomplete: false });
    expect(choice?.snapshot.servingAmount).toBe(15);
    expect(choiceFromItem({ ...item, servings: [] }, 'x')).toBeNull();
    expect(choiceFromSnapshot(foodSnapshot(), Number.NaN, 'recent').quantity).toBe(1);
    expect(choiceFromSnapshot(foodSnapshot(), -2, 'recent').quantity).toBe(1);
    expect(choiceFromSnapshot(foodSnapshot(), 2.5, 'recent').quantity).toBe(2.5);
  });

  it('matches every search word in the name or brand, ignoring accents and case', () => {
    expect(matchesWords({ title: 'Crème fraîche', brand: 'Président' }, queryWords('creme PRESIDENT'))).toBe(true);
    expect(matchesWords({ title: 'Crème fraîche', brand: null }, queryWords('creme yogurt'))).toBe(false);
    expect(matchesWords({ title: 'Anything', brand: null }, queryWords('   '))).toBe(true);
    expect(queryWords('a'.repeat(1000))[0]!.length).toBeLessThanOrEqual(80);
  });

  it('shows each food once, in its most personal list', () => {
    const fav = choiceFromSnapshot(foodSnapshot({ foodId: 'bundled:egg' }), 1, 'fav');
    const recent = choiceFromSnapshot(foodSnapshot({ foodId: 'bundled:egg' }), 2, 'recent');
    const other = choiceFromSnapshot(foodSnapshot({ foodId: 'bundled:salmon' }), 1, 'recent');
    expect(dedupeChoiceLists([[fav], [recent, other]])).toEqual([[fav], [other]]);
  });

  it('turns a saved snapshot back into a loggable food', () => {
    const restored = snapshotToItem(foodSnapshot({ servingId: '85g', servingLabel: '3 oz (85 g)', servingAmount: 85 }));
    expect(restored.defaultServingId).toBe('85g');
    expect(restored.servings.map((s) => s.amount)).toEqual(expect.arrayContaining([85, 100]));
    expect(sanitizeFoodItem(restored)).not.toBeNull();
  });
});

describe('recipe drafts', () => {
  const egg = foodSnapshot({ foodId: 'bundled:egg', name: 'Egg', servingAmount: 50, servingLabel: '1 egg', nutrientsPer100: { energy_kcal: 143, protein_g: 12.6 } });

  it('adds, changes and removes ingredients without touching the original', () => {
    const empty = emptyRecipeDraft();
    const one = addIngredient(empty, egg, 2);
    expect(empty.ingredients).toHaveLength(0);
    expect(one.ingredients[0]).toMatchObject({ quantity: 2, amount: 100 });
    const changed = setIngredientQuantity(one, 0, 3);
    expect(changed.ingredients[0]).toMatchObject({ quantity: 3, amount: 150 });
    expect(one.ingredients[0]?.quantity).toBe(2);
    expect(setIngredientQuantity(one, 5, 3)).toBe(one);
    expect(removeIngredient(changed, 0).ingredients).toHaveLength(0);
    expect(removeIngredient(changed, -1)).toBe(changed);
    expect(removeIngredient(changed, 1)).toBe(changed);
  });

  it('refuses more than the ingredient limit', () => {
    let draft = emptyRecipeDraft();
    for (let i = 0; i < NUTRITION_LIMITS.maxRecipeIngredients; i++) draft = addIngredient(draft, egg, 1);
    expect(() => addIngredient(draft, egg, 1)).toThrow(RangeError);
  });

  it('previews nutrition per serving and hides it when it can’t be computed', () => {
    expect(recipePreview(emptyRecipeDraft())).toBeNull();
    const draft = { ...addIngredient(emptyRecipeDraft(), egg, 4), servings: 2 };
    const preview = recipePreview(draft);
    expect(preview?.perServing.energy_kcal).toBeCloseTo(143, 0);
    expect(recipePreview({ ...draft, servings: 0 })).toBeNull();
  });

  it('compares drafts by content', () => {
    expect(sameRecipeDraft(emptyRecipeDraft(), emptyRecipeDraft())).toBe(true);
    expect(sameRecipeDraft(emptyRecipeDraft(), { ...emptyRecipeDraft(), name: 'Soup' })).toBe(false);
  });
});
