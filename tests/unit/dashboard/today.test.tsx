/**
 * Today screen helpers: the nutrition rings (with the hide-calories privacy setting), the ring
 * geometry, and which routine is planned for today.
 */
import { render, screen } from '@testing-library/react-native';

import { ringProgress } from '@/components/charts/ProgressRing';
import { buildRings, NutritionRings, spokenValue, type RingDatum } from '@/features/dashboard/components/NutritionRings';
import { dayStartIso, plannedWeekdays, routineForToday } from '@/features/dashboard/useDashboardData';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { ThemeProvider } from '@/theme/ThemeProvider';
import type { DayKey, Weekday } from '@/utils/dates';

const TARGETS = { caloriesKcal: 2100, proteinG: 140, waterMl: 2500, trackCalories: true, trackMacros: true, trackWater: true };

function rings(overrides: Partial<Parameters<typeof buildRings>[0]> = {}): RingDatum[] {
  return buildRings({ caloriesKcal: 1234, proteinG: 96, waterMl: 1250, targets: TARGETS, hideCalories: false, unitSystem: 'metric', ...overrides });
}

function ring(list: RingDatum[], key: RingDatum['key']): RingDatum {
  const found = list.find((r) => r.key === key);
  if (!found) throw new Error(`no ${key} ring`);
  return found;
}

describe('buildRings', () => {
  it('builds calories, protein and water in that order with targets', () => {
    const list = rings();
    expect(list.map((r) => r.key)).toEqual(['calories', 'protein', 'water']);
    expect(ring(list, 'calories')).toMatchObject({ value: 1234, target: 2100, valueText: '1,234', targetText: '2,100 kcal', hidden: false });
    expect(ring(list, 'protein')).toMatchObject({ value: 96, target: 140, valueText: '96', targetText: '140 g' });
    expect(ring(list, 'water')).toMatchObject({ value: 1250, target: 2500, unit: 'ml', valueText: '1.25', targetText: '2.5 L' });
  });

  it('shows water under a litre in millilitres', () => {
    expect(ring(rings({ waterMl: 750 }), 'water').valueText).toBe('750');
  });

  it('converts water to fluid ounces for imperial units', () => {
    const water = ring(rings({ unitSystem: 'imperial', waterMl: 1000 }), 'water');
    expect(water).toMatchObject({ unit: 'fl oz', value: 34, target: 85, valueText: '34', targetText: '85 fl oz' });
  });

  it('carries no amount and no target for hidden calories', () => {
    const calories = ring(rings({ hideCalories: true }), 'calories');
    expect(calories).toMatchObject({ hidden: true, value: 0, target: null, valueText: '', targetText: null });
    expect(JSON.stringify(calories)).not.toContain('1234');
    expect(JSON.stringify(calories)).not.toContain('2100');
  });

  it('hides only calories: protein and water stay visible', () => {
    const list = rings({ hideCalories: true });
    expect(ring(list, 'protein').hidden).toBe(false);
    expect(ring(list, 'water').hidden).toBe(false);
  });

  it('drops targets that are not tracked', () => {
    const list = rings({ targets: { ...TARGETS, trackCalories: false, trackMacros: false, trackWater: false } });
    for (const r of list) {
      expect(r.target).toBeNull();
      expect(r.targetText).toBeNull();
    }
  });

  it('treats missing targets (no plan yet) as no target', () => {
    for (const r of rings({ targets: null })) expect(r.target).toBeNull();
  });

  it.each([0, -50, Number.NaN, Number.POSITIVE_INFINITY, null])('treats a target of %p as no target', (bad) => {
    const list = rings({ targets: { ...TARGETS, caloriesKcal: bad, proteinG: bad, waterMl: bad } });
    for (const r of list) {
      expect(r.target).toBeNull();
      expect(r.targetText).toBeNull();
      expect(spokenValue(r)).toMatch(/no target set$/);
    }
  });
});

describe('spokenValue', () => {
  it('reads the amount, the target and the percentage', () => {
    const list = rings();
    expect(spokenValue(ring(list, 'calories'))).toBe('1,234 kilocalories of 2,100 kcal, 59 percent');
    expect(spokenValue(ring(list, 'protein'))).toBe('96 grams of 140 g, 69 percent');
    expect(spokenValue(ring(list, 'water'))).toBe('1,250 millilitres of 2.5 L, 50 percent');
  });

  it('reads going over a target as a plain percentage', () => {
    expect(spokenValue(ring(rings({ proteinG: 210 }), 'protein'))).toBe('210 grams of 140 g, 150 percent');
  });

  it('never reads a hidden amount', () => {
    const text = spokenValue(ring(rings({ hideCalories: true }), 'calories'));
    expect(text).toBe('Calories hidden');
    expect(text).not.toMatch(/\d/);
  });

  it('uses fluid ounces for imperial water', () => {
    expect(spokenValue(ring(rings({ unitSystem: 'imperial', waterMl: 1000 }), 'water'))).toBe('34 fluid ounces of 85 fl oz, 40 percent');
  });
});

describe('ringProgress', () => {
  it('is the fraction of the target', () => {
    expect(ringProgress(50, 200)).toBe(0.25);
    expect(ringProgress(200, 200)).toBe(1);
  });

  it('caps at two laps so a huge day stays readable', () => {
    expect(ringProgress(1500, 1000)).toBe(1.5);
    expect(ringProgress(1e9, 1000)).toBe(2);
  });

  it('draws nothing when hidden, whatever the amount', () => {
    expect(ringProgress(1500, 1000, true)).toBe(0);
  });

  it.each([
    [null, 100],
    [100, null],
    [100, 0],
    [100, -10],
    [Number.NaN, 100],
    [100, Number.NaN],
    [Number.POSITIVE_INFINITY, 100],
    [-20, 100],
  ])('draws nothing for value %p and target %p', (value, target) => {
    expect(ringProgress(value, target)).toBe(0);
  });
});

describe('NutritionRings', () => {
  async function renderRings(list: RingDatum[], emptyDay = false) {
    return render(
      <ThemeProvider>
        <NutritionRings rings={list} emptyDay={emptyDay} />
      </ThemeProvider>,
    );
  }

  it('shows each amount and target', async () => {
    await renderRings(rings());
    expect(screen.getByText('1,234')).toBeOnTheScreen();
    expect(screen.getByText('of 2,100')).toBeOnTheScreen();
    expect(screen.getByText('kcal')).toBeOnTheScreen();
    expect(screen.getByText('of 140 g')).toBeOnTheScreen();
  });

  it('never renders or announces hidden calories', async () => {
    await renderRings(rings({ hideCalories: true }));
    expect(screen.queryByText('1,234')).toBeNull();
    expect(screen.queryByText(/2,100/)).toBeNull();
    expect(screen.getByText('Hidden')).toBeOnTheScreen();
    const card = screen.getByTestId('today-rings');
    expect(card.props.accessibilityLabel).toContain('Calories hidden');
    expect(card.props.accessibilityLabel).not.toContain('1,234');
    expect(card.props.accessibilityLabel).not.toContain('kilocalories');
  });

  it('prompts for targets when none are set', async () => {
    await renderRings(rings({ targets: null }));
    expect(screen.getByText('Set targets in Profile to see progress toward them.')).toBeOnTheScreen();
  });

  it('prefers the empty-day hint over the targets hint', async () => {
    await renderRings(rings({ targets: null, caloriesKcal: 0, proteinG: 0, waterMl: 0 }), true);
    expect(screen.getByText('Nothing logged yet today. Tap a ring to open your diary.')).toBeOnTheScreen();
    expect(screen.queryByText('Set targets in Profile to see progress toward them.')).toBeNull();
  });
});

function routine(id: string, days: Weekday[], archivedAt: string | null = null): Routine {
  return { id, name: id, notes: null, scheduledWeekdays: days, position: 0, archivedAt, exercises: [], createdAt: '', updatedAt: '' };
}

function session(routineId: string | null): WorkoutSession {
  return { id: `s-${routineId}`, routineId, name: 'Session', startedAt: '', endedAt: null, status: 'completed', notes: null, rating: null, bodyweightKg: null, exercises: [], createdAt: '', updatedAt: '' };
}

// 2026-12-16 is a Wednesday (weekday 3).
const WEDNESDAY = '2026-12-16' as DayKey;

describe('plannedWeekdays', () => {
  it('joins the days of every active routine', () => {
    expect([...plannedWeekdays([routine('a', [1, 3]), routine('b', [3, 5])])].sort()).toEqual([1, 3, 5]);
  });

  it('ignores archived routines', () => {
    expect([...plannedWeekdays([routine('a', [1], '2026-01-01T00:00:00Z')])]).toEqual([]);
  });

  it('is empty with no routines', () => {
    expect(plannedWeekdays([]).size).toBe(0);
  });
});

describe('routineForToday', () => {
  it('picks the first routine planned for today', () => {
    expect(routineForToday([routine('mon', [1]), routine('wed', [3]), routine('wed2', [3])], [], WEDNESDAY)?.id).toBe('wed');
  });

  it('skips routines already done today', () => {
    expect(routineForToday([routine('wed', [3]), routine('wed2', [3])], [session('wed')], WEDNESDAY)?.id).toBe('wed2');
  });

  it('is null once everything planned is done', () => {
    expect(routineForToday([routine('wed', [3])], [session('wed')], WEDNESDAY)).toBeNull();
  });

  it('does not count a free workout (no routine) as doing a planned one', () => {
    expect(routineForToday([routine('wed', [3])], [session(null)], WEDNESDAY)?.id).toBe('wed');
  });

  it('skips archived routines', () => {
    expect(routineForToday([routine('wed', [3], '2026-12-01T00:00:00Z')], [], WEDNESDAY)).toBeNull();
  });

  it('is null on a rest day', () => {
    expect(routineForToday([routine('mon', [1])], [], WEDNESDAY)).toBeNull();
  });
});

describe('dayStartIso', () => {
  it('is local midnight of that day', () => {
    const start = new Date(dayStartIso(WEDNESDAY));
    expect([start.getFullYear(), start.getMonth(), start.getDate(), start.getHours(), start.getMinutes()]).toEqual([2026, 11, 16, 0, 0]);
  });
});
