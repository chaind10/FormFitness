import { generateInsights, topInsight, type InsightContext } from '@/features/ai-coach/logic/insights';
import { addDays, assertDayKey } from '@/utils/dates';

const today = assertDayKey('2026-12-16');

function ctx(patch: Partial<InsightContext> = {}): InsightContext {
  return {
    today,
    isMinor: false,
    goal: 'build_muscle',
    hideWeight: false,
    hideCalories: false,
    targets: {
      caloriesKcal: 2700,
      proteinG: 160,
      waterMl: 2500,
      workoutsPerWeek: 4,
      trackCalories: true,
      trackMacros: true,
      trackWater: true,
    },
    recentDays: Array.from({ length: 7 }, (_, i) => ({
      dayKey: addDays(today, -(i + 1)),
      entries: 5,
      caloriesKcal: 2650,
      proteinG: 150,
      waterMl: 2400,
    })),
    sessionsLast28Days: 10,
    sessionsLast14Days: 5,
    balanceLast14Days: { pushSets: 20, pullSets: 18, lowerSets: 20, upperSets: 38 },
    weeklyStreak: 0,
    consecutiveTrainingDays: 1,
    weightRateKgPerWeek: null,
    latestTrendKg: null,
    ...patch,
  };
}

describe('insights', () => {
  it('falls back to a gentle general insight when everything looks fine', () => {
    expect(topInsight(ctx())?.id).toBe('volume-distribution');
  });

  it('encourages new users to start', () => {
    const ids = generateInsights(ctx({ sessionsLast28Days: 0, sessionsLast14Days: 0, recentDays: [] })).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['start-training', 'start-logging']));
  });

  it('flags low protein only with enough logged days', () => {
    const lowProtein = ctx({ recentDays: ctx().recentDays.map((d) => ({ ...d, proteinG: 90 })) });
    expect(generateInsights(lowProtein).map((i) => i.id)).toContain('protein-below-target');
    const fewDays = ctx({ recentDays: ctx().recentDays.slice(0, 2).map((d) => ({ ...d, proteinG: 90 })) });
    expect(generateInsights(fewDays).map((i) => i.id)).not.toContain('protein-below-target');
  });

  it('detects push/pull imbalance in either direction', () => {
    const push = generateInsights(ctx({ balanceLast14Days: { pushSets: 24, pullSets: 6, lowerSets: 10, upperSets: 30 } }));
    expect(push.find((i) => i.id === 'push-pull-balance')?.body).toMatch(/24 pushing sets and 6 pulling sets/);
    const pull = generateInsights(ctx({ balanceLast14Days: { pushSets: 4, pullSets: 20, lowerSets: 10, upperSets: 24 } }));
    expect(pull.find((i) => i.id === 'push-pull-balance')?.body).toMatch(/20 pulling sets/);
  });

  it('suggests rest after many consecutive days, with high priority', () => {
    expect(topInsight(ctx({ consecutiveTrainingDays: 7 }))?.id).toBe('recovery-days-in-a-row');
  });

  it('warns adults about fast weight loss but never minors', () => {
    const adult = ctx({ goal: 'lose_fat', weightRateKgPerWeek: -1.2, latestTrendKg: 80 });
    expect(topInsight(adult)?.id).toBe('weight-dropping-fast');
    const minor = ctx({ goal: 'lose_fat', isMinor: true, weightRateKgPerWeek: -1.2, latestTrendKg: 80 });
    expect(generateInsights(minor).map((i) => i.id)).not.toContain('weight-dropping-fast');
    const hidden = ctx({ goal: 'lose_fat', hideWeight: true, weightRateKgPerWeek: -1.2, latestTrendKg: 80 });
    expect(generateInsights(hidden).map((i) => i.id)).not.toContain('weight-dropping-fast');
  });

  it('flags under-fuelling with age-appropriate wording', () => {
    const lowDays = ctx().recentDays.map((d) => ({ ...d, caloriesKcal: 1200 }));
    const adult = generateInsights(ctx({ recentDays: lowDays })).find((i) => i.id === 'under-fueling')!;
    expect(adult.title).toMatch(/under-fuelling/);
    const minor = generateInsights(ctx({ recentDays: lowDays, isMinor: true })).find((i) => i.id === 'under-fueling')!;
    expect(minor.title).toMatch(/growth/);
    expect(minor.body).toMatch(/doctor or dietitian/);
  });

  it('never produces shaming language', () => {
    const everything = generateInsights(
      ctx({
        consecutiveTrainingDays: 8,
        weeklyStreak: 3,
        goal: 'lose_fat',
        weightRateKgPerWeek: -1.5,
        latestTrendKg: 70,
        balanceLast14Days: { pushSets: 30, pullSets: 2, lowerSets: 0, upperSets: 32 },
        recentDays: ctx().recentDays.map((d) => ({ ...d, proteinG: 20, waterMl: 500, caloriesKcal: 900 })),
      }),
    );
    const text = everything.map((i) => `${i.title} ${i.body}`).join(' ').toLowerCase();
    for (const word of ['fail', 'bad', 'lazy', 'cheat', 'guilt', 'shame', 'should be ashamed', 'too fat']) {
      expect(text).not.toContain(word);
    }
    // Sorted by priority
    const priorities = everything.map((i) => i.priority);
    expect([...priorities].sort((a, b) => b - a)).toEqual(priorities);
  });

  it('respects disabled tracking', () => {
    const off = ctx({
      targets: { ...ctx().targets, trackCalories: false, trackMacros: false, trackWater: false },
      recentDays: ctx().recentDays.map((d) => ({ ...d, proteinG: 10, waterMl: 100, caloriesKcal: 500 })),
    });
    const ids = generateInsights(off).map((i) => i.id);
    expect(ids).not.toContain('protein-below-target');
    expect(ids).not.toContain('hydration-low');
    expect(ids).not.toContain('under-fueling');
  });
});
