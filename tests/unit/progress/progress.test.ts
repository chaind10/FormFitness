import {
  consecutiveTrainingDays,
  groupSetsInRange,
  muscleSetsInRange,
  patternBalance,
  weekConsistency,
  weeklyStreak,
  weeklyTrendRate,
  weeklyVolume,
  weightTrend,
} from '@/features/progress/logic/progress';
import { addDays, assertDayKey, type DayKey } from '@/utils/dates';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

const today = assertDayKey('2026-12-16'); // Wednesday
const d = (s: string) => assertDayKey(s);

describe('weekConsistency', () => {
  it('marks completed, planned and rest days without a failure state', () => {
    const week = weekConsistency({
      today,
      weekStartsOn: 1,
      completedDays: new Set(['2026-12-14', '2026-12-18']),
      plannedWeekdays: new Set([1, 3, 5]),
    });
    expect(week.map((x) => x.status)).toEqual(['completed', 'rest', 'planned', 'rest', 'completed', 'rest', 'rest']);
    expect(week[2]!.isToday).toBe(true);
    expect(week.filter((x) => x.isFuture)).toHaveLength(4);
  });
});

describe('weeklyStreak', () => {
  const sessionsOn = (days: string[]) => days.map(d);

  it('counts consecutive weeks meeting the target', () => {
    const days = sessionsOn(['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-14', '2026-12-15']);
    expect(weeklyStreak({ today, weekStartsOn: 1, sessionDays: days, targetPerWeek: 2 })).toBe(3);
  });

  it('does not break the streak for an unfinished current week', () => {
    const days = sessionsOn(['2026-12-08', '2026-12-10']);
    expect(weeklyStreak({ today, weekStartsOn: 1, sessionDays: days, targetPerWeek: 2 })).toBe(1);
  });

  it('breaks on a missed week and handles no data', () => {
    const days = sessionsOn(['2026-11-24', '2026-11-26', '2026-12-08', '2026-12-10']);
    expect(weeklyStreak({ today, weekStartsOn: 1, sessionDays: days, targetPerWeek: 2 })).toBe(1);
    expect(weeklyStreak({ today, weekStartsOn: 1, sessionDays: [], targetPerWeek: 3 })).toBe(0);
    expect(weeklyStreak({ today, weekStartsOn: 1, sessionDays: days, targetPerWeek: 0 })).toBe(1);
  });
});

describe('consecutiveTrainingDays', () => {
  it('counts back from today or yesterday', () => {
    const days = [d('2026-12-13'), d('2026-12-14'), d('2026-12-15')];
    expect(consecutiveTrainingDays(today, days)).toBe(3);
    expect(consecutiveTrainingDays(today, [...days, today])).toBe(4);
    expect(consecutiveTrainingDays(today, [d('2026-12-10')])).toBe(0);
  });
});

describe('weightTrend', () => {
  it('smooths fluctuations and averages same-day weigh-ins', () => {
    const entries = [
      { dayKey: d('2026-12-01'), weightKg: 80 },
      { dayKey: d('2026-12-02'), weightKg: 81 },
      { dayKey: d('2026-12-02'), weightKg: 80 },
      { dayKey: d('2026-12-03'), weightKg: 79 },
    ];
    const trend = weightTrend(entries);
    expect(trend).toHaveLength(3);
    expect(trend[0]!.trendKg).toBe(80);
    expect(trend[1]).toMatchObject({ weightKg: 80.5, trendKg: 80.05 });
    expect(trend[2]!.trendKg).toBeLessThan(80.05);
  });

  it('compounds smoothing across gaps and ignores invalid weights', () => {
    const trend = weightTrend([
      { dayKey: d('2026-12-01'), weightKg: 80 },
      { dayKey: d('2026-12-11'), weightKg: 70 },
      { dayKey: d('2026-12-12'), weightKg: -5 },
      { dayKey: d('2026-12-13'), weightKg: Number.NaN },
    ]);
    expect(trend).toHaveLength(2);
    // 1 - 0.9^10 ≈ 0.651 of the gap is absorbed
    expect(trend[1]!.trendKg).toBeCloseTo(80 - 6.51, 1);
  });

  it('computes a weekly rate only with enough data', () => {
    const entries = Array.from({ length: 21 }, (_, i) => ({ dayKey: addDays(d('2026-11-25'), i), weightKg: 80 - i * 0.1 }));
    const points = weightTrend(entries);
    const rate = weeklyTrendRate(points, today)!;
    expect(rate).toBeLessThan(0);
    expect(rate).toBeGreaterThan(-0.7);
    expect(weeklyTrendRate(points.slice(-3), today)).toBeNull();
    expect(weeklyTrendRate([], today)).toBeNull();
  });
});

describe('training analytics', () => {
  const at = (day: string) => ({ startedAt: `${day}T12:00:00.000Z`, endedAt: `${day}T13:00:00.000Z` });
  const sessions = [
    session([sessionExercise('barbell-bench-press', [doneSet(80, 8), doneSet(80, 8)]), sessionExercise('dumbbell-row', [doneSet(30, 10)])], at('2026-12-14')),
    session([sessionExercise('back-squat', [doneSet(100, 5), doneSet(100, 5), doneSet(100, 5)])], at('2026-12-09')),
    session([sessionExercise('overhead-press', [doneSet(50, 5)])], { ...at('2026-12-15'), status: 'discarded' }),
    session([sessionExercise('deadlift', [doneSet(140, 5)])], at('2026-10-01')),
  ];

  it('aggregates weekly volume and ignores discarded sessions', () => {
    const weeks = weeklyVolume({ sessions, today, weekStartsOn: 1, weeks: 3 });
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(weeks.map((w) => w.volumeKg)).toEqual([0, 1500, 1580]);
    expect(weeks.map((w) => w.sessions)).toEqual([0, 1, 1]);
  });

  it('caps the number of weeks', () => {
    expect(weeklyVolume({ sessions: [], today, weekStartsOn: 1, weeks: 10_000 })).toHaveLength(104);
    expect(weeklyVolume({ sessions: [], today, weekStartsOn: 1, weeks: 0 })).toHaveLength(1);
  });

  it('counts muscle sets in a date range', () => {
    const muscles = muscleSetsInRange(sessions, d('2026-12-07'), today);
    expect(muscles.chest).toBe(2);
    expect(muscles.quads).toBe(3);
    expect(muscles.front_delts).toBe(1); // only from bench secondary (discarded OHP ignored)
  });

  it('counts each set once per muscle group', () => {
    // Three squat sets are three leg sets, not quads + glutes + half each for hamstrings and adductors.
    // Bench: chest 2, shoulders and arms 0.5 a set. Row: back 1, arms and shoulders 0.5. Squat: back
    // (lower back) and core (abs) 0.5 a set.
    expect(groupSetsInRange(sessions, d('2026-12-07'), today)).toEqual({ chest: 2, back: 2.5, shoulders: 1.5, arms: 1.5, core: 1.5, legs: 3 });
    // The discarded session and days outside the range don't count.
    expect(groupSetsInRange(sessions, d('2026-12-15'), d('2026-12-15'))).toEqual({ chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 });
    expect(groupSetsInRange([], d('2026-12-01'), today)).toEqual({ chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 });
  });

  it('measures push/pull and upper/lower balance', () => {
    const balance = patternBalance(sessions, d('2026-12-02'), today);
    expect(balance).toEqual({ pushSets: 2, pullSets: 1, lowerSets: 3, upperSets: 3 });
  });

  it('uses local days for range filtering', () => {
    const empty = muscleSetsInRange(sessions, d('2027-01-01'), d('2027-01-31') as DayKey);
    expect(empty).toEqual({});
  });
});
