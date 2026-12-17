/**
 * What the Nutrition screens show: portion and nutrient formatting, the copy-to days, quick water
 * amounts, and the hide-calories privacy setting on every card that can show calories.
 */
import type { Nutrients } from '@shared/food-model.ts';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import type { StoredTargets } from '@/features/goals/types';
import { copyTargetDays } from '@/features/nutrition/components/CopySheet';
import { DaySummaryCard, remainingText } from '@/features/nutrition/components/DaySummaryCard';
import { formatQuantity, portionLabel, portionSummary } from '@/features/nutrition/components/FoodRow';
import { EntryRow } from '@/features/nutrition/components/EntryRow';
import { MealCard, mealFoodsText } from '@/features/nutrition/components/MealCard';
import { formatNutrient, MacroSummary, NutrientTable } from '@/features/nutrition/components/NutritionFacts';
import { sumNutrients } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry, FoodSnapshot } from '@/features/nutrition/types';
import { quickWaterAmounts } from '@/features/nutrition/useQuickWater';
import { waterProgressText } from '@/features/nutrition/components/WaterCard';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { DayKey } from '@/utils/dates';

const OATS: FoodSnapshot = {
  foodId: 'usda:1',
  source: 'usda',
  name: 'Rolled oats',
  brand: null,
  baseUnit: 'g',
  nutrientsPer100: { energy_kcal: 379, protein_g: 13.2, carbs_g: 67.7, fat_g: 6.5 },
  servingId: 'cup',
  servingLabel: '1/2 cup',
  servingAmount: 40,
  imageUrl: null,
};

const BY_WEIGHT: FoodSnapshot = { ...OATS, servingId: 'amount', servingLabel: '1 g', servingAmount: 1 };

function entry(id: string, food: FoodSnapshot, quantity: number, nutrients: Nutrients): DiaryEntry {
  return { id, dayKey: '2026-12-16' as DayKey, mealKey: 'breakfast', food, quantity, amount: quantity * food.servingAmount, nutrients, position: 0, createdAt: '', updatedAt: '' };
}

function targets(overrides: Partial<StoredTargets> = {}): StoredTargets {
  return {
    id: 't1',
    effectiveFrom: '2026-12-01' as DayKey,
    primaryGoal: 'maintain' as StoredTargets['primaryGoal'],
    goalPace: 'steady' as StoredTargets['goalPace'],
    approvedAt: '',
    createdAt: '',
    updatedAt: '',
    caloriesKcal: 2100,
    proteinG: 140,
    carbsG: 230,
    fatG: 70,
    waterMl: 2500,
    workoutsPerWeek: 3,
    trackCalories: true,
    trackMacros: true,
    trackWater: true,
    ...overrides,
  };
}

async function show(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('remainingText', () => {
  it('says what is left', () => {
    expect(remainingText(1500, 2100, 'kcal')).toBe('600 kcal left');
  });

  it('says when the day is right on target, after rounding', () => {
    expect(remainingText(2100, 2100, 'kcal')).toBe('Right on target');
    expect(remainingText(2099.6, 2100, 'kcal')).toBe('Right on target');
  });

  it('says how far over a target is, as information', () => {
    expect(remainingText(2350, 2100, 'kcal')).toBe('250 kcal over target');
  });

  it('formats large numbers with separators', () => {
    expect(remainingText(0, 12000, 'kcal')).toBe('12,000 kcal left');
  });
});

describe('copyTargetDays', () => {
  const today = '2026-12-16' as DayKey;

  it('offers yesterday, today and the next two days for a meal', () => {
    expect(copyTargetDays({ kind: 'meal', fromDay: today, fromMeal: 'lunch', count: 2 }, today)).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  });

  it('adds the source day first when a meal comes from further back', () => {
    expect(copyTargetDays({ kind: 'meal', fromDay: '2026-12-01' as DayKey, fromMeal: 'lunch', count: 1 }, today)).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ]);
  });

  it('never offers copying a whole day onto itself', () => {
    const days = copyTargetDays({ kind: 'day', fromDay: today, count: 5 }, today);
    expect(days).not.toContain(today);
    expect(days).toEqual(['2026-12-15', '2026-12-17', '2026-12-18']);
  });

  it('crosses month and year ends', () => {
    expect(copyTargetDays({ kind: 'day', fromDay: '2026-12-01' as DayKey, count: 1 }, '2026-12-31' as DayKey)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('portions', () => {
  it('formats quantities to at most two decimals', () => {
    expect(formatQuantity(2)).toBe('2');
    expect(formatQuantity(1.5)).toBe('1.5');
    expect(formatQuantity(1 / 3)).toBe('0.33');
    expect(formatQuantity(0.004)).toBe('0');
  });

  it('labels one serving by its name', () => {
    expect(portionLabel(OATS, 1)).toBe('1/2 cup');
  });

  it('labels several servings with a multiplier', () => {
    expect(portionLabel(OATS, 2)).toBe('2 × 1/2 cup');
    expect(portionLabel(OATS, 0.75)).toBe('0.75 × 1/2 cup');
  });

  it('labels a weighed amount in grams', () => {
    expect(portionLabel(BY_WEIGHT, 155)).toBe('155 g');
    expect(portionLabel(BY_WEIGHT, 12.345)).toBe('12.3 g');
  });

  it('summarises a portion with calories and protein', () => {
    expect(portionSummary(OATS, 2, false)).toBe('2 × 1/2 cup · 303 kcal · 11 g protein');
  });

  it('leaves calories out when hidden', () => {
    const text = portionSummary(OATS, 2, true);
    expect(text).toBe('2 × 1/2 cup · 11 g protein');
    expect(text).not.toContain('kcal');
  });

  it('leaves out values the food does not list', () => {
    expect(portionSummary({ ...OATS, nutrientsPer100: {} }, 1, false)).toBe('1/2 cup');
  });

  it.each([Number.NaN, -1, Number.POSITIVE_INFINITY])('shows no nutrients for a broken quantity (%p)', (quantity) => {
    expect(portionSummary(OATS, quantity, false)).not.toMatch(/kcal|protein/);
  });
});

describe('formatNutrient', () => {
  it('rounds to the nutrient’s precision', () => {
    expect(formatNutrient('protein_g', 12.345)).toBe('12.3 g');
    expect(formatNutrient('energy_kcal', 379.6)).toBe('380 kcal');
    expect(formatNutrient('sodium_mg', 1234.4)).toBe('1,234 mg');
  });

  it('shows a trace amount as less than the smallest step rather than zero', () => {
    expect(formatNutrient('protein_g', 0.04)).toBe('<0.1 g');
    expect(formatNutrient('sodium_mg', 0.2)).toBe('<1 mg');
  });

  it('shows a true zero as zero', () => {
    expect(formatNutrient('fat_g', 0)).toBe('0 g');
  });
});

describe('quickWaterAmounts', () => {
  it('offers common glass and bottle sizes in millilitres', () => {
    expect(quickWaterAmounts('metric')).toEqual([250, 330, 500]);
  });

  it('offers 8, 12 and 16 fl oz, stored in millilitres', () => {
    expect(quickWaterAmounts('imperial')).toEqual([237, 355, 473]);
  });
});

describe('DaySummaryCard', () => {
  const totals = sumNutrients([{ energy_kcal: 1520, protein_g: 98, carbs_g: 160, fat_g: 52 }]);

  it('shows calories against the target, as "Energy intake"', async () => {
    await show(<DaySummaryCard totals={totals} targets={targets()} hideCalories={false} />);
    expect(screen.getByText('Energy intake')).toBeOnTheScreen();
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('580 kcal left');
    expect(screen.getByLabelText('1,520 kilocalories of 2,100')).toHaveTextContent('1,520 / 2,100 kcal');
  });

  it('shows each macro with its target', async () => {
    await show(<DaySummaryCard totals={totals} targets={targets()} hideCalories={false} />);
    expect(screen.getByText('Protein 98 g')).toBeOnTheScreen();
    expect(screen.getByText('Carbs 160 g')).toBeOnTheScreen();
    expect(screen.getByText('Fat 52 g')).toBeOnTheScreen();
    expect(screen.getByLabelText('Protein: 98 grams of 140')).toBeOnTheScreen();
    expect(screen.getByText('of 230 g')).toBeOnTheScreen();
  });

  it('shows macros without targets when none are tracked', async () => {
    await show(<DaySummaryCard totals={totals} targets={targets({ trackMacros: false })} hideCalories={false} />);
    expect(screen.getByLabelText('Fat: 52 grams')).toBeOnTheScreen();
    expect(screen.queryByText(/^of /)).toBeNull();
  });

  it('shows no calorie figures at all when calories are hidden', async () => {
    await show(<DaySummaryCard totals={totals} targets={targets()} hideCalories />);
    expect(screen.getByText('Calories hidden')).toBeOnTheScreen();
    expect(screen.queryByText('Energy intake')).toBeNull();
    expect(screen.queryByText(/1,520/)).toBeNull();
    expect(screen.queryByText(/2,100/)).toBeNull();
    expect(screen.queryByTestId('kcal-remaining')).toBeNull();
    expect(screen.queryByLabelText(/kilocalories/)).toBeNull();
    // Macros stay visible.
    expect(screen.getByText('Protein 98 g')).toBeOnTheScreen();
  });

  it('notes foods that do not list calories', async () => {
    const partial = sumNutrients([{ energy_kcal: 300, protein_g: 10 }, { protein_g: 5 }, { protein_g: 2 }]);
    await show(<DaySummaryCard totals={partial} targets={targets()} hideCalories={false} />);
    expect(screen.getByText("2 foods don't list calories, so the real total may be higher.")).toBeOnTheScreen();
  });

  it('offers to set targets only when none are tracked', async () => {
    const onSetTargets = jest.fn();
    await show(<DaySummaryCard totals={totals} targets={targets({ trackCalories: false, trackMacros: false })} hideCalories={false} onSetTargets={onSetTargets} />);
    expect(screen.getByTestId('set-targets')).toBeOnTheScreen();
    expect(screen.queryByTestId('kcal-remaining')).toBeNull();
    expect(screen.getByText('1,520 kcal')).toBeOnTheScreen();
  });

  it('does not offer targets when they are set', async () => {
    await show(<DaySummaryCard totals={totals} targets={targets()} hideCalories={false} onSetTargets={jest.fn()} />);
    expect(screen.queryByTestId('set-targets')).toBeNull();
  });

  it('opens the micronutrients', async () => {
    const onViewNutrients = jest.fn();
    await show(<DaySummaryCard totals={totals} targets={targets()} hideCalories={false} onViewNutrients={onViewNutrients} />);
    fireEvent.press(screen.getByTestId('view-nutrients'));
    expect(onViewNutrients).toHaveBeenCalledTimes(1);
  });

  it('shows an empty day as zero, not as missing', async () => {
    await show(<DaySummaryCard totals={sumNutrients([])} targets={targets()} hideCalories={false} />);
    expect(screen.getByText('0 / 2,100 kcal')).toBeOnTheScreen();
    expect(screen.getByTestId('kcal-remaining')).toHaveTextContent('2,100 kcal left');
    expect(screen.getByText('Protein 0 g')).toBeOnTheScreen();
  });
});

describe('mealFoodsText', () => {
  it('names one or two foods', () => {
    expect(mealFoodsText(['Banana'])).toBe('Banana');
    expect(mealFoodsText(['Banana', 'Rolled oats'])).toBe('Banana & Rolled oats');
  });

  it('counts the rest after two', () => {
    expect(mealFoodsText(['Banana', 'Rolled oats', 'Milk'])).toBe('Banana, Rolled oats & 1 more');
    expect(mealFoodsText(['A', 'B', 'C', 'D', 'E'])).toBe('A, B & 3 more');
  });

  it('is empty for an empty meal', () => {
    expect(mealFoodsText([])).toBe('');
  });
});

describe('MealCard', () => {
  const entries = [entry('e1', OATS, 2, { energy_kcal: 303.2, protein_g: 10.6 }), entry('e2', BY_WEIGHT, 155, { energy_kcal: 587.45, protein_g: 20.5 })];
  const totals = sumNutrients(entries.map((e) => e.nutrients));

  function meal(hideCalories: boolean, list = entries, handlers = { onOpen: jest.fn(), onAdd: jest.fn() }) {
    return show(<MealCard mealKey="breakfast" name="Breakfast" entries={list} totals={sumNutrients(list.map((e) => e.nutrients))} hideCalories={hideCalories} {...handlers} />);
  }

  it('shows the foods and the meal totals', async () => {
    await meal(false);
    expect(screen.getByText('Rolled oats & Rolled oats')).toBeOnTheScreen();
    expect(screen.getByText('891 kcal · 31 g protein')).toBeOnTheScreen();
    expect(screen.getByText('Edit')).toBeOnTheScreen();
    expect(screen.getByTestId('meal-breakfast').props.accessibilityLabel).toBe('Breakfast: Rolled oats & Rolled oats. 891 kilocalories · 31 g protein');
    expect(totals.count).toBe(2);
  });

  it('keeps calories out of the meal and its label when hidden', async () => {
    await meal(true);
    expect(screen.queryByText(/kcal/)).toBeNull();
    expect(screen.getByText('31 g protein')).toBeOnTheScreen();
    expect(screen.getByTestId('meal-breakfast').props.accessibilityLabel).not.toMatch(/kilocalories|calories/i);
  });

  it('opens a meal with food in it', async () => {
    const handlers = { onOpen: jest.fn(), onAdd: jest.fn() };
    await meal(false, entries, handlers);
    fireEvent.press(screen.getByTestId('meal-breakfast'));
    expect(handlers.onOpen).toHaveBeenCalledWith('breakfast');
    expect(handlers.onAdd).not.toHaveBeenCalled();
  });

  it('adds food to an empty meal', async () => {
    const handlers = { onOpen: jest.fn(), onAdd: jest.fn() };
    await meal(false, [], handlers);
    expect(screen.getByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByText('Add')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('meal-breakfast'));
    expect(handlers.onAdd).toHaveBeenCalledWith('breakfast');
    expect(handlers.onOpen).not.toHaveBeenCalled();
  });
});

describe('EntryRow', () => {
  it('shows the food, its portion and calories', async () => {
    const onPress = jest.fn();
    const e = entry('e1', OATS, 2, { energy_kcal: 303.2, protein_g: 10.6 });
    await show(<EntryRow entry={e} hideCalories={false} onPress={onPress} />);
    expect(screen.getByText('Rolled oats')).toBeOnTheScreen();
    expect(screen.getByText('2 × 1/2 cup')).toBeOnTheScreen();
    expect(screen.getByText('303 kcal')).toBeOnTheScreen();
    expect(screen.getByTestId('entry-e1').props.accessibilityLabel).toContain('303 kilocalories');
    fireEvent.press(screen.getByTestId('entry-e1'));
    expect(onPress).toHaveBeenCalledWith(e);
  });

  it('keeps calories out when hidden', async () => {
    await show(<EntryRow entry={entry('e2', BY_WEIGHT, 155, { energy_kcal: 587.45 })} hideCalories onPress={jest.fn()} />);
    expect(screen.queryByText(/kcal/)).toBeNull();
    expect(screen.getByText('155 g')).toBeOnTheScreen();
    expect(screen.getByTestId('entry-e2').props.accessibilityLabel).not.toMatch(/kilocalories|calories/i);
  });

  it('says when a food lists no calories instead of showing zero', async () => {
    await show(<EntryRow entry={entry('e3', OATS, 1, { protein_g: 5 })} hideCalories={false} onPress={jest.fn()} />);
    expect(screen.getByText('–')).toBeOnTheScreen();
    expect(screen.getByTestId('entry-e3').props.accessibilityLabel).toContain('Calories not listed');
  });
});

describe('waterProgressText', () => {
  it('shows the total in the target’s unit, as in the designs', () => {
    expect(waterProgressText(1500, 2500, 'metric')).toBe('1.5 / 2.5 L');
    expect(waterProgressText(250, 2700, 'metric')).toBe('0.25 / 2.7 L');
    expect(waterProgressText(3125, 2500, 'metric')).toBe('3.13 / 2.5 L');
  });

  it('stays in millilitres for a target under a litre', () => {
    expect(waterProgressText(250, 750, 'metric')).toBe('250 / 750 ml');
  });

  it('shows only the total without a usable target', () => {
    expect(waterProgressText(0, null, 'metric')).toBe('0 ml');
    expect(waterProgressText(1500, 0, 'metric')).toBe('1.5 L');
    expect(waterProgressText(1500, Number.NaN, 'metric')).toBe('1.5 L');
  });

  it('uses fluid ounces in imperial units', () => {
    expect(waterProgressText(473, 2366, 'imperial')).toBe('16 / 80 fl oz');
  });
});

describe('NutritionFacts', () => {
  const nutrients: Nutrients = { energy_kcal: 379, protein_g: 13.2, carbs_g: 67.7, fat_g: 6.5, sodium_mg: 6 };

  it('shows calories and macros', async () => {
    await show(<MacroSummary nutrients={nutrients} hideCalories={false} />);
    expect(screen.getByLabelText('379 kilocalories')).toBeOnTheScreen();
    expect(screen.getByLabelText('Protein: 13.2 g')).toBeOnTheScreen();
  });

  it('leaves calories out of the summary when hidden', async () => {
    await show(<MacroSummary nutrients={nutrients} hideCalories />);
    expect(screen.queryByText('379')).toBeNull();
    expect(screen.queryByLabelText(/kilocalories/)).toBeNull();
    expect(screen.getByLabelText('Protein: 13.2 g')).toBeOnTheScreen();
  });

  it('says when a food does not list calories instead of showing zero', async () => {
    await show(<MacroSummary nutrients={{ protein_g: 3 }} hideCalories={false} />);
    expect(screen.getByLabelText('Calories not listed')).toBeOnTheScreen();
  });

  it('leaves the calorie row out of the full table when hidden', async () => {
    await show(<NutrientTable nutrients={nutrients} hideCalories />);
    expect(screen.queryByLabelText(/^Calories:/)).toBeNull();
    expect(screen.getByLabelText('Sodium: 6 mg')).toBeOnTheScreen();
  });

  it('shows every listed nutrient, and only those', async () => {
    await show(<NutrientTable nutrients={nutrients} hideCalories={false} />);
    expect(screen.getByLabelText('Calories: 379 kcal')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/^Fiber:/)).toBeNull();
  });

  it('says so when a food lists nothing (or only calories, while hidden)', async () => {
    await show(<NutrientTable nutrients={{ energy_kcal: 100 }} hideCalories />);
    expect(screen.getByText('No nutrition values are listed for this food.')).toBeOnTheScreen();
  });
});
