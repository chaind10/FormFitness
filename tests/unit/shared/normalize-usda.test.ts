import {
  convertMass,
  mapUsdaNutrients,
  normalizeUsdaFoodDetail,
  normalizeUsdaSearchFood,
  normalizeUsdaSearchResponse,
  tidyFoodName,
} from '@shared/normalize-usda.ts';

const srLegacyChicken = {
  fdcId: 171477,
  description: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
  dataType: 'SR Legacy',
  foodNutrients: [
    { nutrientId: 1003, nutrientName: 'Protein', unitName: 'G', value: 31.0 },
    { nutrientId: 1004, nutrientName: 'Total lipid (fat)', unitName: 'G', value: 3.57 },
    { nutrientId: 1005, nutrientName: 'Carbohydrate, by difference', unitName: 'G', value: 0 },
    { nutrientId: 1008, nutrientName: 'Energy', unitName: 'KCAL', value: 165 },
    { nutrientId: 1093, nutrientName: 'Sodium, Na', unitName: 'MG', value: 74 },
    { nutrientId: 1106, nutrientName: 'Vitamin A, RAE', unitName: 'UG', value: 6 },
  ],
  foodMeasures: [{ disseminationText: '1 cup, chopped or diced', gramWeight: 140 }],
};

const brandedBar = {
  fdcId: 2000001,
  description: "PEANUT BUTTER PROTEIN BAR",
  dataType: 'Branded',
  brandOwner: 'ACME FOODS INC.',
  gtinUpc: '036000291452',
  servingSize: 60,
  servingSizeUnit: 'g',
  householdServingFullText: '1 BAR',
  foodNutrients: [
    { nutrientId: 1008, unitName: 'KCAL', value: 400 },
    { nutrientId: 1003, unitName: 'G', value: 33.3 },
    { nutrientId: 1093, unitName: 'MG', value: 350 },
  ],
};

describe('mapUsdaNutrients', () => {
  it('maps ids and converts units', () => {
    const n = mapUsdaNutrients(srLegacyChicken.foodNutrients);
    expect(n).toMatchObject({ energy_kcal: 165, protein_g: 31, fat_g: 3.57, carbs_g: 0, sodium_mg: 74, vitamin_a_ug: 6 });
  });

  it('falls back to Atwater energy and to kJ when kcal is missing', () => {
    expect(mapUsdaNutrients([{ nutrientId: 2047, unitName: 'KCAL', value: 52 }]).energy_kcal).toBe(52);
    expect(mapUsdaNutrients([{ nutrientId: 1062, unitName: 'kJ', value: 418.4 }]).energy_kcal).toBe(100);
  });

  it('reads the detail endpoint shape', () => {
    const n = mapUsdaNutrients([{ nutrient: { id: 1003, unitName: 'g' }, amount: 12.5 }]);
    expect(n.protein_g).toBe(12.5);
  });

  it('drops negative, non-finite and implausible values', () => {
    const n = mapUsdaNutrients([
      { nutrientId: 1003, unitName: 'G', value: -1 },
      { nutrientId: 1004, unitName: 'G', value: 250 },
      { nutrientId: 1008, unitName: 'KCAL', value: 'NaN' },
    ]);
    expect(n).toEqual({});
  });

  it('ignores garbage input', () => {
    expect(mapUsdaNutrients(null)).toEqual({});
    expect(mapUsdaNutrients('nope')).toEqual({});
    expect(mapUsdaNutrients([null, 1, 'x', {}])).toEqual({});
  });
});

describe('convertMass', () => {
  it('converts between g, mg and µg', () => {
    expect(convertMass(1, 'g', 'mg')).toBe(1000);
    expect(convertMass(2500, 'ug', 'mg')).toBeCloseTo(2.5);
    expect(convertMass(1, 'IU', 'mg')).toBeUndefined();
  });
});

describe('normalizeUsdaSearchFood', () => {
  it('normalises SR Legacy foods with household measures', () => {
    const item = normalizeUsdaSearchFood(srLegacyChicken)!;
    expect(item.id).toBe('usda:171477');
    expect(item.baseUnit).toBe('g');
    expect(item.servings[0]).toEqual({ id: '100g', label: '100 g', amount: 100 });
    expect(item.servings).toContainEqual(expect.objectContaining({ amount: 140 }));
    expect(item.defaultServingId).toBe('100g');
    expect(item.attribution).toMatch(/USDA/);
  });

  it('normalises branded foods: title case, barcode, serving default', () => {
    const item = normalizeUsdaSearchFood(brandedBar)!;
    expect(item.name).toBe('Peanut Butter Protein Bar');
    expect(item.brand).toBe('Acme Foods Inc.');
    expect(item.barcode).toBe('0036000291452');
    expect(item.defaultServingId).toBe('serving');
    expect(item.servings.find((s) => s.id === 'serving')).toEqual({ id: 'serving', label: '1 bar (60 g)', amount: 60 });
  });

  it('marks foods without energy as incomplete', () => {
    const item = normalizeUsdaSearchFood({ fdcId: 1, description: 'Mystery', foodNutrients: [] })!;
    expect(item.isIncomplete).toBe(true);
  });

  it.each([
    ['null', null],
    ['missing id', { description: 'x' }],
    ['non-integer id', { fdcId: 1.5, description: 'x' }],
    ['negative id', { fdcId: -1, description: 'x' }],
    ['missing description', { fdcId: 5 }],
  ])('rejects %s', (_label, input) => {
    expect(normalizeUsdaSearchFood(input)).toBeNull();
  });

  it('uses millilitres for liquid branded foods', () => {
    const item = normalizeUsdaSearchFood({ ...brandedBar, servingSizeUnit: 'MLT', servingSize: 250 })!;
    expect(item.baseUnit).toBe('ml');
    expect(item.servings[0]!.label).toBe('100 ml');
  });

  it('truncates absurdly long descriptions', () => {
    const item = normalizeUsdaSearchFood({ fdcId: 9, description: 'a'.repeat(1000) })!;
    expect(item.name.length).toBeLessThanOrEqual(200);
  });
});

describe('normalizeUsdaFoodDetail', () => {
  it('adds portions from the detail endpoint', () => {
    const item = normalizeUsdaFoodDetail({
      ...srLegacyChicken,
      foodPortions: [
        { amount: 1, gramWeight: 86, modifier: 'unit (yield from 1 lb ready-to-cook chicken)', measureUnit: { name: 'undetermined' } },
        { amount: 0.5, gramWeight: 0, modifier: 'breast' },
        { portionDescription: '1 cup', gramWeight: 140 },
      ],
    })!;
    expect(item.servings.some((s) => s.amount === 86)).toBe(true);
    expect(item.servings.every((s) => s.amount > 0)).toBe(true);
  });
});

describe('normalizeUsdaSearchResponse', () => {
  it('keeps valid foods and drops malformed rows', () => {
    const items = normalizeUsdaSearchResponse({ foods: [srLegacyChicken, null, { fdcId: 'x' }, brandedBar] });
    expect(items.map((i) => i.id)).toEqual(['usda:171477', 'usda:2000001']);
  });

  it('handles empty and invalid responses', () => {
    expect(normalizeUsdaSearchResponse({})).toEqual([]);
    expect(normalizeUsdaSearchResponse(undefined)).toEqual([]);
  });
});

describe('tidyFoodName', () => {
  it('only rewrites all-caps names', () => {
    expect(tidyFoodName('GREEK YOGURT, PLAIN')).toBe('Greek Yogurt, Plain');
    expect(tidyFoodName('Bananas, raw')).toBe('Bananas, raw');
    expect(tidyFoodName('KFC')).toBe('KFC');
  });
});
