/** The day's micronutrient totals, their label Daily Values, and how many foods each is based on. */
import { coverageNote, LABEL_DAILY_VALUES, micronutrientSections } from '@/features/nutrition/logic/micronutrients';
import { sumNutrients } from '@/features/nutrition/logic/nutrients';

function row(sections: ReturnType<typeof micronutrientSections>, key: string) {
  for (const s of sections) for (const r of s.rows) if (r.key === key) return r;
  throw new Error(`no row ${key}`);
}

describe('micronutrientSections', () => {
  it('groups the nutrients like a label', () => {
    const sections = micronutrientSections(sumNutrients([]));
    expect(sections.map((s) => s.title)).toEqual(['Carbohydrate details', 'Fat details', 'Minerals', 'Vitamins', 'Other']);
    expect(sections[2]!.rows.map((r) => r.label)).toEqual(['Sodium', 'Potassium', 'Calcium', 'Iron', 'Magnesium', 'Zinc']);
  });

  it('never lists calories or macros, which have their own card', () => {
    const keys = micronutrientSections(sumNutrients([])).flatMap((s) => s.rows.map((r) => r.key));
    for (const k of ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g']) expect(keys).not.toContain(k);
  });

  it('adds up the foods and works out the label Daily Value', () => {
    const sections = micronutrientSections(sumNutrients([{ sodium_mg: 1000, fiber_g: 7 }, { sodium_mg: 840, fiber_g: 7 }]));
    expect(row(sections, 'sodium_mg')).toMatchObject({ value: 1840, percentDailyValue: 80, listedBy: 2, foods: 2 });
    expect(row(sections, 'fiber_g')).toMatchObject({ value: 14, percentDailyValue: 50 });
  });

  it('has no Daily Value for nutrients that labels give none', () => {
    const sections = micronutrientSections(sumNutrients([{ sugars_g: 30, trans_fat_g: 1, caffeine_mg: 95 }]));
    expect(row(sections, 'sugars_g').percentDailyValue).toBeNull();
    expect(row(sections, 'trans_fat_g').percentDailyValue).toBeNull();
    expect(row(sections, 'caffeine_mg').percentDailyValue).toBeNull();
  });

  it('keeps a nutrient no food lists as unknown, not zero', () => {
    const sections = micronutrientSections(sumNutrients([{ sodium_mg: 200 }]));
    expect(row(sections, 'vitamin_d_ug')).toMatchObject({ value: null, percentDailyValue: null, listedBy: 0, foods: 1 });
  });

  it('counts the foods each total is based on', () => {
    const sections = micronutrientSections(sumNutrients([{ iron_mg: 2 }, { iron_mg: 1 }, { protein_g: 20 }]));
    expect(row(sections, 'iron_mg')).toMatchObject({ value: 3, listedBy: 2, foods: 3, percentDailyValue: 17 });
  });

  it('keeps a true zero as zero', () => {
    const sections = micronutrientSections(sumNutrients([{ added_sugars_g: 0 }]));
    expect(row(sections, 'added_sugars_g')).toMatchObject({ value: 0, percentDailyValue: 0, listedBy: 1 });
  });

  it('copes with very large days', () => {
    const many = Array.from({ length: 500 }, () => ({ sodium_mg: 40000 }));
    const sodium = row(micronutrientSections(sumNutrients(many)), 'sodium_mg');
    expect(sodium.value).toBe(20_000_000);
    expect(Number.isFinite(sodium.percentDailyValue)).toBe(true);
  });

  it('uses the FDA label Daily Values', () => {
    expect(LABEL_DAILY_VALUES).toMatchObject({ sodium_mg: 2300, fiber_g: 28, calcium_mg: 1300, iron_mg: 18, vitamin_d_ug: 20, vitamin_b12_ug: 2.4, added_sugars_g: 50 });
  });
});

describe('coverageNote', () => {
  it('says nothing when every food lists the nutrient', () => {
    expect(coverageNote({ listedBy: 3, foods: 3 })).toBeNull();
    expect(coverageNote({ listedBy: 0, foods: 0 })).toBeNull();
  });

  it('says how many foods list it', () => {
    expect(coverageNote({ listedBy: 2, foods: 5 })).toBe('Listed by 2 of 5 foods');
  });

  it('says when no food lists it', () => {
    expect(coverageNote({ listedBy: 0, foods: 1 })).toBe("This food doesn't list it");
    expect(coverageNote({ listedBy: 0, foods: 4 })).toBe('None of these foods list it');
  });
});
