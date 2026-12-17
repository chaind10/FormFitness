import {
  chartWeeks,
  describeWeightChange,
  formatLoad,
  formatPercentChange,
  planWeeks,
  PROGRESS_RANGES,
  RANGE_LABELS,
  RANGE_NAMES,
  RANGE_PERIODS,
  rangeDays,
  rangeStart,
  rangeWeeks,
  recentWeeks,
  recordRows,
  scheduledPerWeekday,
  spokenLoad,
  volumeComparison,
  weightChangeKg,
  workoutConsistency,
} from '@/features/progress/logic/overview';
import type { TrendPoint } from '@/features/progress/logic/progress';
import type { RecordEvent } from '@/features/workouts/logic/records';
import { assertDayKey, type DayKey } from '@/utils/dates';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

const today = assertDayKey('2026-12-16'); // Wednesday
const d = (s: string) => assertDayKey(s);
const MINUS = '\u2212';

describe('ranges', () => {
  it('match the designs: 1W, 1M, 3M and 1Y, each with a spoken name and a period', () => {
    expect(PROGRESS_RANGES.map((r) => RANGE_LABELS[r])).toEqual(['1W', '1M', '3M', '1Y']);
    for (const r of PROGRESS_RANGES) {
      expect(RANGE_NAMES[r]).toMatch(/^Past /);
      expect(RANGE_PERIODS[r].length).toBeGreaterThan(0);
      expect(rangeWeeks(r)).toBeGreaterThan(0);
      expect(planWeeks(r)).toBeGreaterThan(0);
      expect(planWeeks(r)).toBeLessThanOrEqual(rangeWeeks(r));
    }
  });

  it('starts each range so it covers exactly its number of days, today included', () => {
    expect(rangeStart('week', today)).toBe('2026-12-10');
    expect(rangeDays('week')).toBe(7);
    expect(rangeStart('month', today)).toBe('2026-11-17');
    expect(rangeStart('year', today)).toBe('2025-12-17');
  });
});

describe('weightChangeKg', () => {
  const trend = (points: [string, number][]): TrendPoint[] => points.map(([day, kg]) => ({ dayKey: d(day), weightKg: kg, trendKg: kg }));

  it('measures the trend from the first weigh-in in the range to the latest', () => {
    const points = trend([
      ['2026-11-01', 70],
      ['2026-11-20', 75.2],
      ['2026-12-01', 75.8],
      ['2026-12-15', 76.4],
    ]);
    expect(weightChangeKg(points, rangeStart('month', today))).toBeCloseTo(1.2);
  });

  it('is null with fewer than two weigh-ins in the range, so no change is invented', () => {
    expect(weightChangeKg([], today)).toBeNull();
    expect(weightChangeKg(trend([['2026-12-15', 76]]), rangeStart('week', today))).toBeNull();
    expect(weightChangeKg(trend([['2026-10-01', 80], ['2026-12-15', 76]]), rangeStart('week', today))).toBeNull();
  });

  it('ignores a broken value rather than returning NaN', () => {
    expect(weightChangeKg(trend([['2026-12-14', Number.NaN], ['2026-12-15', 76]]), rangeStart('week', today))).toBeNull();
  });
});

describe('describeWeightChange', () => {
  it('signs the change and names the period', () => {
    expect(describeWeightChange(1.2, 'month', 'metric')).toBe('+1.2 kg this month');
    expect(describeWeightChange(-0.44, 'week', 'metric')).toBe(`${MINUS}0.4 kg this week`);
    expect(describeWeightChange(-0.9, 'quarter', 'imperial')).toBe(`${MINUS}2.0 lb in 3 months`);
    expect(describeWeightChange(1, 'month', 'metric')).toBe('+1.0 kg this month');
  });

  it('calls a change under 0.05 kg steady, and says nothing without data', () => {
    expect(describeWeightChange(0.04, 'year', 'metric')).toBe('Steady this year');
    expect(describeWeightChange(-0, 'month', 'metric')).toBe('Steady this month');
    expect(describeWeightChange(null, 'month', 'metric')).toBeNull();
    expect(describeWeightChange(Number.POSITIVE_INFINITY, 'month', 'metric')).toBeNull();
  });
});

describe('workoutConsistency', () => {
  const days = (...list: string[]): DayKey[] => list.map(d);

  it('counts workouts against the weekly target over the weeks of the range, this week included', () => {
    // Weeks starting Nov 23, Nov 30, Dec 7 and Dec 14; three of four workouts a week.
    const sessionDays = days('2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30', '2026-12-02', '2026-12-04', '2026-12-06', '2026-12-08', '2026-12-10', '2026-12-12', '2026-12-14', '2026-12-15');
    const result = workoutConsistency({ sessionDays, today, weekStartsOn: 1, weeks: 4, targetPerWeek: 4 });
    expect(result).toEqual({ completed: 12, planned: 16, percent: 75, weeks: 4, fromSchedule: false });
  });

  it('leaves out weeks before the person started', () => {
    const result = workoutConsistency({ sessionDays: days('2026-12-14'), today, weekStartsOn: 1, weeks: 52, targetPerWeek: 3, since: d('2026-12-10') });
    expect(result.weeks).toBe(2);
    expect(result.planned).toBe(6);
    expect(result.completed).toBe(1);
  });

  it('treats a start date in the future as this week only', () => {
    const result = workoutConsistency({ sessionDays: [], today, weekStartsOn: 1, weeks: 13, targetPerWeek: 2, since: d('2027-03-01') });
    expect(result).toEqual({ completed: 0, planned: 2, percent: 0, weeks: 1, fromSchedule: false });
  });

  it('ignores workouts outside the weeks counted and in the future', () => {
    const result = workoutConsistency({ sessionDays: days('2026-12-13', '2026-12-17', '2026-12-14'), today, weekStartsOn: 1, weeks: 1, targetPerWeek: 3 });
    expect(result.completed).toBe(1);
  });

  it('caps the percentage at 100 when more was done than planned', () => {
    const result = workoutConsistency({ sessionDays: days('2026-12-14', '2026-12-15', '2026-12-16'), today, weekStartsOn: 1, weeks: 1, targetPerWeek: 2 });
    expect(result.completed).toBe(3);
    expect(result.percent).toBe(100);
  });

  it('keeps the target sensible for zero, fractional, huge or missing values', () => {
    const base = { sessionDays: [], today, weekStartsOn: 1 as const, weeks: 1 };
    expect(workoutConsistency({ ...base, targetPerWeek: 0 }).planned).toBe(1);
    expect(workoutConsistency({ ...base, targetPerWeek: 3.7 }).planned).toBe(3);
    expect(workoutConsistency({ ...base, targetPerWeek: 1000 }).planned).toBe(14);
    expect(workoutConsistency({ ...base, targetPerWeek: Number.NaN }).planned).toBe(3);
    expect(workoutConsistency({ ...base, targetPerWeek: 3, weeks: 0 }).weeks).toBe(1);
  });

  it('follows the weekly schedule up to today when there is one, so a week in progress is not counted as missed', () => {
    // Monday, Tuesday, Thursday and Saturday; today is Wednesday Dec 16.
    const scheduled = scheduledPerWeekday([{ scheduledWeekdays: [1, 4], archivedAt: null }, { scheduledWeekdays: [2, 6], archivedAt: null }]);
    const sessionDays = days('2026-11-23', '2026-11-24', '2026-11-26', '2026-11-28', '2026-11-30', '2026-12-01', '2026-12-03', '2026-12-07', '2026-12-08', '2026-12-10', '2026-12-12', '2026-12-14', '2026-12-15');
    const result = workoutConsistency({ sessionDays, today, weekStartsOn: 1, weeks: 4, targetPerWeek: 3, scheduled });
    // Three full weeks of four, plus Monday and Tuesday this week.
    expect(result).toEqual({ completed: 13, planned: 14, percent: 93, weeks: 4, fromSchedule: true });
  });

  it('falls back to the weekly target when nothing is scheduled so far', () => {
    const scheduled = scheduledPerWeekday([{ scheduledWeekdays: [5], archivedAt: null }]);
    const result = workoutConsistency({ sessionDays: [], today, weekStartsOn: 1, weeks: 1, targetPerWeek: 3, scheduled });
    expect(result.fromSchedule).toBe(false);
    expect(result.planned).toBe(3);
  });

  it('follows the chosen first day of the week', () => {
    // A Sunday workout belongs to this week when weeks start on Sunday, to last week when they start on Monday.
    const sunday = days('2026-12-13');
    expect(workoutConsistency({ sessionDays: sunday, today, weekStartsOn: 0, weeks: 1, targetPerWeek: 3 }).completed).toBe(1);
    expect(workoutConsistency({ sessionDays: sunday, today, weekStartsOn: 1, weeks: 1, targetPerWeek: 3 }).completed).toBe(0);
  });
});

describe('scheduledPerWeekday', () => {
  it('counts scheduled workouts per weekday, skipping archived routines and repeats', () => {
    expect(
      scheduledPerWeekday([
        { scheduledWeekdays: [1, 3, 3], archivedAt: null },
        { scheduledWeekdays: [1], archivedAt: null },
        { scheduledWeekdays: [0, 6], archivedAt: '2026-12-01T00:00:00.000Z' },
      ]),
    ).toEqual([0, 2, 0, 1, 0, 0, 0]);
    expect(scheduledPerWeekday([])).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('recentWeeks', () => {
  it('lists the last five weeks oldest first, ending with this week', () => {
    const weeks = recentWeeks({ sessionDays: [d('2026-12-14'), d('2026-12-15'), d('2026-12-08'), d('2026-11-16'), d('2026-11-17')], today, weekStartsOn: 1, targetPerWeek: 2 });
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(weeks.map((w) => w.met)).toEqual([true, false, false, false, true]);
    expect(weeks.map((w) => w.workouts)).toEqual([2, 0, 0, 1, 2]);
    expect(weeks.filter((w) => w.current).map((w) => w.weekStart)).toEqual(['2026-12-14']);
  });

  it('does not count future-dated workouts and bounds the number of weeks', () => {
    const weeks = recentWeeks({ sessionDays: [d('2026-12-18'), d('2026-12-19')], today, weekStartsOn: 1, targetPerWeek: 1, weeks: 1 });
    expect(weeks).toHaveLength(1);
    expect(weeks[0]!.workouts).toBe(0);
    expect(recentWeeks({ sessionDays: [], today, weekStartsOn: 1, targetPerWeek: 1, weeks: 500 })).toHaveLength(12);
    expect(recentWeeks({ sessionDays: [], today, weekStartsOn: 1, targetPerWeek: 1, weeks: 0 })).toHaveLength(1);
  });
});

describe('volumeComparison', () => {
  const at = (day: string) => ({ startedAt: `${day}T12:00:00.000Z`, endedAt: `${day}T13:00:00.000Z` });
  const bench = (day: string, kg: number) => session([sessionExercise('barbell-bench-press', [doneSet(kg, 10)])], at(day));

  it('compares the last days with the same number of days before them', () => {
    const sessions = [bench('2026-12-15', 100), bench('2026-12-11', 80), bench('2026-12-08', 50), bench('2026-12-03', 40), bench('2026-11-20', 500)];
    const week = volumeComparison(sessions, today, 7);
    expect(week.volumeKg).toBe(1800);
    expect(week.previousKg).toBe(900);
    expect(week.changePercent).toBeCloseTo(100);
    expect(week.sessions).toBe(2);
    expect(week.workingSets).toBe(2);
  });

  it('has no change to show when there was nothing before', () => {
    const result = volumeComparison([bench('2026-12-15', 100)], today, 30);
    expect(result.changePercent).toBeNull();
    expect(volumeComparison([], today, 7)).toEqual({ volumeKg: 0, previousKg: 0, changePercent: null, sessions: 0, workingSets: 0 });
  });

  it('gives no change when the person’s history doesn’t cover the earlier window', () => {
    const sessions = [bench('2026-12-15', 100), bench('2026-12-08', 50)];
    // Started on 5 Dec, after the earlier week began (3 Dec): the change would only measure when they began.
    const partial = volumeComparison(sessions, today, 7, d('2026-12-05'));
    expect(partial.changePercent).toBeNull();
    expect(partial.previousKg).toBe(500);
    expect(partial.volumeKg).toBe(1000);
    // Started on the first day of the earlier week, or before it: compared as usual.
    expect(volumeComparison(sessions, today, 7, d('2026-12-03')).changePercent).toBeCloseTo(100);
    expect(volumeComparison(sessions, today, 7, d('2025-01-01')).changePercent).toBeCloseTo(100);
  });

  it('shows a drop as a negative change, and skips discarded and future workouts', () => {
    const discarded = session([sessionExercise('back-squat', [doneSet(200, 10)])], { ...at('2026-12-15'), status: 'discarded' });
    const future = bench('2026-12-20', 300);
    const result = volumeComparison([bench('2026-12-15', 50), bench('2026-12-05', 100), discarded, future], today, 7);
    expect(result.volumeKg).toBe(500);
    expect(result.changePercent).toBeCloseTo(-50);
  });
});

describe('chartWeeks', () => {
  it('charts the whole range for a long history, or when the start is unknown', () => {
    expect(chartWeeks('year', today, 1, null)).toBe(52);
    expect(chartWeeks('quarter', today, 1, d('2020-01-01'))).toBe(13);
    expect(chartWeeks('week', today, 1, d('2020-01-01'))).toBe(1);
  });

  it('starts at the week the history began, with at least one week', () => {
    // Wednesday 16 Dec 2026; with Monday starts this week began on 14 Dec.
    expect(chartWeeks('year', today, 1, d('2026-12-14'))).toBe(1);
    expect(chartWeeks('year', today, 1, d('2026-12-13'))).toBe(2); // that Sunday belongs to the week of 7 Dec
    expect(chartWeeks('year', today, 0, d('2026-12-13'))).toBe(1); // with Sunday starts it begins this week
    expect(chartWeeks('year', today, 1, d('2026-11-11'))).toBe(6);
    expect(chartWeeks('month', today, 1, d('2026-11-11'))).toBe(5); // never more than the range
  });

  it('ignores a start date in the future, such as from a wrong clock', () => {
    expect(chartWeeks('year', today, 1, d('2026-12-20'))).toBe(52);
  });
});

describe('formatLoad and spokenLoad', () => {
  it('uses tonnes from 1,000 kg and thousands of pounds from 10,000 lb', () => {
    expect(formatLoad(42_800, 'metric')).toBe('42.8 t');
    expect(formatLoad(850, 'metric')).toBe('850 kg');
    expect(formatLoad(999.6, 'metric')).toBe('1 t');
    expect(formatLoad(0, 'metric')).toBe('0 kg');
    expect(formatLoad(42_800, 'imperial')).toBe('94.4k lb');
    expect(formatLoad(800, 'imperial')).toBe('1,764 lb');
  });

  it('never shows a negative or broken load', () => {
    expect(formatLoad(-5, 'metric')).toBe('0 kg');
    expect(formatLoad(Number.NaN, 'metric')).toBe('–');
    expect(formatLoad(Number.POSITIVE_INFINITY, 'imperial')).toBe('–');
  });

  it('spells the units out for screen readers', () => {
    expect(spokenLoad(42_800, 'metric')).toBe('42.8 tonnes');
    expect(spokenLoad(850, 'metric')).toBe('850 kilograms');
    expect(spokenLoad(800, 'imperial')).toBe('1,764 pounds');
    expect(spokenLoad(Number.NaN, 'metric')).toBe('not available');
  });
});

describe('formatPercentChange', () => {
  it('signs the change with one decimal below 100%', () => {
    expect(formatPercentChange(8.43)).toBe('+8.4%');
    expect(formatPercentChange(-3.06)).toBe(`${MINUS}3.1%`);
    expect(formatPercentChange(250.4)).toBe('+250%');
    expect(formatPercentChange(99.96)).toBe('+100%');
    expect(formatPercentChange(12_345)).toBe('+12,345%');
  });

  it('shows no sign for no change and a dash for broken input', () => {
    expect(formatPercentChange(0)).toBe('0%');
    expect(formatPercentChange(0.04)).toBe('0%');
    expect(formatPercentChange(-0.04)).toBe('0%');
    expect(formatPercentChange(Number.NaN)).toBe('–');
  });
});

describe('recordRows', () => {
  const event = (exerciseId: string, kind: RecordEvent['kind'], value: number, achievedAt: string): RecordEvent => ({
    exerciseId,
    exerciseName: exerciseId.replace(/-/g, ' '),
    kind,
    value,
    previous: value - 1,
    sessionId: `s-${achievedAt}`,
    achievedAt,
  });

  it('keeps one row per exercise, preferring the heaviest weight, newest exercises first', () => {
    const rows = recordRows(
      [
        event('bench', 'maxReps', 12, '2026-12-15T10:00:00.000Z'),
        event('bench', 'maxWeightKg', 85, '2026-12-10T10:00:00.000Z'),
        event('squat', 'bestE1rmKg', 130, '2026-12-12T10:00:00.000Z'),
        event('bench', 'maxWeightKg', 80, '2026-12-01T10:00:00.000Z'),
        event('squat', 'maxSetVolumeKg', 2000, '2026-12-12T10:00:00.000Z'),
      ],
      '2026-11-17T00:00:00.000Z',
    );
    expect(rows.map((r) => [r.exerciseId, r.kind, r.value])).toEqual([
      ['bench', 'maxWeightKg', 85],
      ['squat', 'bestE1rmKg', 130],
    ]);
  });

  it('leaves out records before the range and limits the rows', () => {
    const events = Array.from({ length: 9 }, (_, i) => event(`lift-${i}`, 'maxWeightKg', 50 + i, `2026-12-0${i + 1}T10:00:00.000Z`));
    expect(recordRows(events, '2026-12-05T00:00:00.000Z').map((r) => r.exerciseId)).toEqual(['lift-8', 'lift-7', 'lift-6', 'lift-5', 'lift-4']);
    expect(recordRows(events, '2026-12-05T00:00:00.000Z', 2)).toHaveLength(2);
    expect(recordRows(events, '2027-01-01T00:00:00.000Z')).toEqual([]);
    expect(recordRows(events, '2026-12-01T00:00:00.000Z', -1)).toEqual([]);
  });

  it('does not depend on the order of the events', () => {
    const events = [event('row', 'maxWeightKg', 60, '2026-12-02T10:00:00.000Z'), event('row', 'maxWeightKg', 65, '2026-12-09T10:00:00.000Z')];
    expect(recordRows(events, '2026-12-01T00:00:00.000Z')[0]!.value).toBe(65);
    expect(recordRows([...events].reverse(), '2026-12-01T00:00:00.000Z')[0]!.value).toBe(65);
  });
});
