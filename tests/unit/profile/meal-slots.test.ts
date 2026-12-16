import { normalizeWidgets } from '@/features/profile/logic/dashboard-widgets';
import {
  draftsFromSlots,
  MAX_MEAL_SLOTS,
  MEAL_NAME_MAX,
  mealSlotsChanged,
  moveItem,
  validateMealDrafts,
  type MealSlotDraft,
} from '@/features/profile/logic/meal-slots';
import { mealKeyFromName, ProfileUpdateSchema } from '@/features/profile/schemas';
import { DASHBOARD_WIDGETS, DEFAULT_MEAL_SLOTS, type DashboardWidgetSetting } from '@/features/profile/types';

const draft = (id: string, name: string, key: string | null = null): MealSlotDraft => ({ id, key, name });

describe('mealKeyFromName', () => {
  it.each([
    ['Pre-workout', 'pre_workout'],
    ['  Second   Breakfast  ', 'second_breakfast'],
    ['Café crème', 'cafe_creme'],
    ['Snack #2!', 'snack_2'],
    ['🍕🍕', 'meal'],
    ['朝食', 'meal'],
    ['___', 'meal'],
  ])('%p → %p', (name, key) => {
    expect(mealKeyFromName(name, [])).toBe(key);
  });

  it('adds a number when the key is taken', () => {
    expect(mealKeyFromName('Lunch', ['lunch'])).toBe('lunch_2');
    expect(mealKeyFromName('Lunch', ['lunch', 'lunch_2', 'lunch_3'])).toBe('lunch_4');
    expect(mealKeyFromName('🍕', ['meal'])).toBe('meal_2');
  });

  it('always produces a key the profile schema accepts, even for long names', () => {
    const long = 'A very long meal name that keeps going well past the limit';
    const key = mealKeyFromName(long, []);
    expect(key.length).toBeLessThanOrEqual(32);
    expect(key).not.toMatch(/_$/);
    expect(mealKeyFromName(long, [key])).toMatch(/^[a-z0-9_]{1,40}$/);
    const words = 'word '.repeat(40);
    expect(mealKeyFromName(words, [])).toMatch(/^[a-z0-9_]{1,40}$/);
  });
});

describe('validateMealDrafts', () => {
  const saved = draftsFromSlots(DEFAULT_MEAL_SLOTS);

  it('keeps existing keys through a rename, so logged food follows the meal', () => {
    const renamed = saved.map((d) => (d.key === 'snacks' ? { ...d, name: '  Treats ' } : d));
    const result = validateMealDrafts(renamed);
    expect(result).toEqual({ ok: true, slots: [...DEFAULT_MEAL_SLOTS.slice(0, 3), { key: 'snacks', name: 'Treats' }] });
  });

  it('gives new meals unique keys that never collide with existing ones', () => {
    const result = validateMealDrafts([draft('a', 'Lunch', 'lunch'), draft('tmp-1', 'Brunch'), draft('tmp-2', 'Lunch box')]);
    expect(result.ok && result.slots.map((s) => s.key)).toEqual(['lunch', 'brunch', 'lunch_box']);
  });

  it('avoids a key already used by a renamed meal', () => {
    // "Dinner" was renamed to "Supper", then a new meal is called "Dinner": it must not reuse the old key.
    const result = validateMealDrafts([draft('dinner', 'Supper', 'dinner'), draft('tmp', 'Dinner')]);
    expect(result.ok && result.slots).toEqual([
      { key: 'dinner', name: 'Supper' },
      { key: 'dinner_2', name: 'Dinner' },
    ]);
  });

  it('requires at least one meal and allows at most the maximum', () => {
    expect(validateMealDrafts([])).toMatchObject({ ok: false, message: 'Keep at least one meal.' });
    const max = Array.from({ length: MAX_MEAL_SLOTS }, (_, i) => draft(`t${i}`, `Meal ${i}`));
    expect(validateMealDrafts(max).ok).toBe(true);
    expect(validateMealDrafts([...max, draft('x', 'One more')])).toMatchObject({ ok: false, message: 'Up to 8 meals.' });
  });

  it('flags blank names', () => {
    expect(validateMealDrafts([draft('a', 'Lunch'), draft('b', '   '), draft('c', '')])).toEqual({
      ok: false,
      message: 'Name each meal.',
      invalidIds: ['b', 'c'],
    });
  });

  it('accepts a name at the length limit and rejects one past it', () => {
    expect(validateMealDrafts([draft('a', 'x'.repeat(MEAL_NAME_MAX))]).ok).toBe(true);
    expect(validateMealDrafts([draft('a', ` ${'x'.repeat(MEAL_NAME_MAX)} `)]).ok).toBe(true);
    expect(validateMealDrafts([draft('a', 'x'.repeat(MEAL_NAME_MAX + 1))])).toMatchObject({ ok: false, invalidIds: ['a'] });
  });

  it('treats names that differ only by case, spacing or Unicode form as duplicates', () => {
    const result = validateMealDrafts([draft('a', 'Lunch'), draft('b', ' lunch '), draft('c', 'Dinner'), draft('d', 'LUNCH')]);
    expect(result).toEqual({ ok: false, message: 'Each meal needs a different name.', invalidIds: ['a', 'b', 'd'] });
    // "ﬁ" (a ligature) and "fi" are the same name after NFKC.
    expect(validateMealDrafts([draft('a', 'ﬁka'), draft('b', 'Fika')]).ok).toBe(false);
  });

  it('produces slots the profile schema accepts', () => {
    const result = validateMealDrafts([draft('a', 'Early fuel'), draft('b', 'Café'), draft('c', '🍕'), draft('d', '🍣')]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(ProfileUpdateSchema.safeParse({ mealSlots: result.slots }).success).toBe(true);
  });
});

describe('mealSlotsChanged', () => {
  const saved = DEFAULT_MEAL_SLOTS;
  it('ignores surrounding spaces but notices renames, reorders, additions and removals', () => {
    const drafts = draftsFromSlots(saved);
    expect(mealSlotsChanged(drafts, saved)).toBe(false);
    expect(mealSlotsChanged(drafts.map((d, i) => (i === 0 ? { ...d, name: ` ${d.name} ` } : d)), saved)).toBe(false);
    expect(mealSlotsChanged(drafts.map((d, i) => (i === 0 ? { ...d, name: 'Brekkie' } : d)), saved)).toBe(true);
    expect(mealSlotsChanged(moveItem(drafts, 0, 1), saved)).toBe(true);
    expect(mealSlotsChanged([...drafts, draft('t', 'Supper')], saved)).toBe(true);
    expect(mealSlotsChanged(drafts.slice(1), saved)).toBe(true);
  });
});

describe('moveItem', () => {
  const list = ['a', 'b', 'c', 'd'] as const;
  it('moves forwards and backwards without touching the original', () => {
    expect(moveItem(list, 0, 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(moveItem(list, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(list, 1, 2)).toEqual(['a', 'c', 'b', 'd']);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });

  it.each([
    [0, 0],
    [-1, 2],
    [2, -1],
    [4, 0],
    [0, 4],
    [Number.NaN, 1],
    [0.5, 2],
    [1, Number.POSITIVE_INFINITY],
  ])('leaves the list as it is for indexes %p → %p', (from, to) => {
    const result = moveItem(list, from, to);
    expect(result).toEqual(list);
    expect(result).not.toBe(list);
  });

  it('handles empty and single-item lists', () => {
    expect(moveItem([], 0, 0)).toEqual([]);
    expect(moveItem(['x'], 0, 0)).toEqual(['x']);
  });
});

describe('normalizeWidgets', () => {
  it('lists every widget, switched off, when nothing is saved', () => {
    expect(normalizeWidgets([])).toEqual(DASHBOARD_WIDGETS.map((key) => ({ key, enabled: false })));
  });

  it('keeps the saved order and drops duplicates and unknown keys', () => {
    const saved = [
      { key: 'sleep', enabled: true },
      { key: 'not_a_widget', enabled: true },
      { key: 'personal_records', enabled: true },
      { key: 'sleep', enabled: false },
    ] as unknown as DashboardWidgetSetting[];
    const result = normalizeWidgets(saved);
    expect(result.slice(0, 2)).toEqual([
      { key: 'sleep', enabled: true },
      { key: 'personal_records', enabled: true },
    ]);
    expect(result).toHaveLength(DASHBOARD_WIDGETS.length);
    expect(new Set(result.map((w) => w.key)).size).toBe(DASHBOARD_WIDGETS.length);
  });

  it('only treats a literal true as enabled', () => {
    const saved = [
      { key: 'sleep', enabled: 'yes' },
      { key: 'mood', enabled: 1 },
    ] as unknown as DashboardWidgetSetting[];
    expect(normalizeWidgets(saved).slice(0, 2)).toEqual([
      { key: 'sleep', enabled: false },
      { key: 'mood', enabled: false },
    ]);
  });
});
