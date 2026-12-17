/**
 * Derivations for the Progress tab. Averages only count days that have data, so an unlogged
 * day never drags an average down or reads as "you ate nothing".
 */
import type { Nutrients } from '@shared/food-model.ts';

import type { LinePoint } from '@/components/charts/LineChart';
import { sessionDayKey, weightTrend, type TrendPoint } from '@/features/progress/logic/progress';
import type { BodyMeasurement } from '@/features/progress/types';
import { summarizeSession, type RecordKind } from '@/features/workouts/logic/performance';
import type { RecordEvent } from '@/features/workouts/logic/records';
import type { WorkoutSession } from '@/features/workouts/types';
import { addDays, compareDayKeys, diffInDays, formatDayShort, startOfWeek, weekdayOf, type DayKey, type Weekday } from '@/utils/dates';
import { formatFixed, formatNumber, formatWeight, kgToLb, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

export const PROGRESS_RANGES = ['week', 'month', 'quarter', 'year'] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number];

export const RANGE_LABELS: Record<ProgressRange, string> = { week: '1W', month: '1M', quarter: '3M', year: '1Y' };
/** Spoken names for the range buttons. */
export const RANGE_NAMES: Record<ProgressRange, string> = { week: 'Past week', month: 'Past month', quarter: 'Past 3 months', year: 'Past year' };
/** How a change over the range is described: "+1.2 kg this month". */
export const RANGE_PERIODS: Record<ProgressRange, string> = { week: 'this week', month: 'this month', quarter: 'in 3 months', year: 'this year' };
const RANGE_DAYS: Record<ProgressRange, number> = { week: 7, month: 30, quarter: 91, year: 365 };
/** Calendar weeks a range covers, the current one included (a month touches five of them). */
const RANGE_WEEKS: Record<ProgressRange, number> = { week: 1, month: 5, quarter: 13, year: 52 };
/** Whole weeks a range stands for when counting planned workouts. */
const PLAN_WEEKS: Record<ProgressRange, number> = { week: 1, month: 4, quarter: 13, year: 52 };

export function rangeStart(range: ProgressRange, today: DayKey): DayKey {
  return addDays(today, -(RANGE_DAYS[range] - 1));
}

export function rangeDays(range: ProgressRange): number {
  return RANGE_DAYS[range];
}

export function rangeWeeks(range: ProgressRange): number {
  return RANGE_WEEKS[range];
}

export function planWeeks(range: ProgressRange): number {
  return PLAN_WEEKS[range];
}

/** Extra history loaded before a range so the trend line has settled when the chart starts. */
export const TREND_LEAD_IN_DAYS = 30;

export function weightPoints(measurements: readonly BodyMeasurement[], from: DayKey, system: UnitSystem): { points: LinePoint[]; trend: TrendPoint[] } {
  const entries = measurements.filter((m) => m.weightKg !== null).map((m) => ({ dayKey: m.dayKey, weightKg: m.weightKg! }));
  const trend = weightTrend(entries);
  const points = trend
    .filter((p) => compareDayKeys(p.dayKey, from) >= 0)
    .map((p) => ({
      x: diffInDays(from, p.dayKey),
      y: weightFromKg(p.weightKg, system),
      trend: weightFromKg(p.trendKg, system),
      label: formatDayShort(p.dayKey),
    }));
  return { points, trend };
}

/**
 * Change of the smoothed trend across the range: from the first weigh-in inside it to the latest.
 * Null with fewer than two weigh-ins in the range, so no change is ever invented.
 */
export function weightChangeKg(trend: readonly TrendPoint[], from: DayKey): number | null {
  const inRange = trend.filter((p) => compareDayKeys(p.dayKey, from) >= 0);
  if (inRange.length < 2) return null;
  const change = inRange[inRange.length - 1]!.trendKg - inRange[0]!.trendKg;
  return Number.isFinite(change) ? change : null;
}

/** "+1.2 kg this month", "−0.4 kg this week", or "Steady this month" for changes under 0.05 kg. */
export function describeWeightChange(kg: number | null, range: ProgressRange, system: UnitSystem): string | null {
  if (kg === null || !Number.isFinite(kg)) return null;
  const period = RANGE_PERIODS[range];
  if (Math.abs(kg) < 0.05) return `Steady ${period}`;
  return `${kg > 0 ? '+' : '\u2212'}${formatFixed(weightFromKg(Math.abs(kg), system), 1)} ${weightUnitLabel(system)} ${period}`;
}

export interface Consistency {
  /** Workouts finished in the period counted. */
  completed: number;
  /** Scheduled workouts up to today, or the weekly target times the weeks counted. */
  planned: number;
  /** 0–100; doing more than planned still reads as 100. */
  percent: number;
  weeks: number;
  /** Whether the plan came from the weekly schedule rather than the weekly target. */
  fromSchedule: boolean;
}

/** Workouts scheduled on each weekday (index 0 is Sunday), from routines that aren't archived. */
export function scheduledPerWeekday(routines: readonly { scheduledWeekdays: readonly Weekday[]; archivedAt: string | null }[]): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const r of routines) {
    if (r.archivedAt) continue;
    for (const day of new Set(r.scheduledWeekdays)) if (day >= 0 && day <= 6) counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

/**
 * Workouts finished against the plan over the last `weeks` calendar weeks, the current one
 * included. With a weekly schedule the plan is the workouts scheduled from the first week up to
 * today, so a week in progress is never counted as missed; without one it is the weekly target for
 * every week. Weeks before `since` (when the person started) are left out, so a new account isn't
 * measured against months it didn't exist for.
 */
export function workoutConsistency(params: {
  sessionDays: readonly DayKey[];
  today: DayKey;
  weekStartsOn: Weekday;
  weeks: number;
  targetPerWeek: number;
  /** From scheduledPerWeekday; omitted or all zero means no schedule. */
  scheduled?: readonly number[] | null;
  since?: DayKey | null;
}): Consistency {
  const target = Number.isFinite(params.targetPerWeek) ? Math.min(14, Math.max(1, Math.floor(params.targetPerWeek))) : 3;
  const currentWeek = startOfWeek(params.today, params.weekStartsOn);
  let firstWeek = addDays(currentWeek, -7 * (Math.max(1, Math.floor(params.weeks)) - 1));
  if (params.since) {
    const sinceWeek = startOfWeek(params.since, params.weekStartsOn);
    if (compareDayKeys(sinceWeek, firstWeek) > 0) firstWeek = compareDayKeys(sinceWeek, currentWeek) > 0 ? currentWeek : sinceWeek;
  }
  const weeks = Math.round(diffInDays(firstWeek, currentWeek) / 7) + 1;
  const completed = params.sessionDays.filter((d) => compareDayKeys(d, firstWeek) >= 0 && compareDayKeys(d, params.today) <= 0).length;
  let planned = 0;
  if (params.scheduled?.some((n) => n > 0)) {
    for (let day = firstWeek; compareDayKeys(day, params.today) <= 0; day = addDays(day, 1)) {
      const n = params.scheduled[weekdayOf(day)] ?? 0;
      if (Number.isFinite(n) && n > 0) planned += Math.min(3, Math.floor(n));
    }
  }
  const fromSchedule = planned > 0;
  if (!fromSchedule) planned = target * weeks;
  return { completed, planned, percent: Math.min(100, Math.round((completed / planned) * 100)), weeks, fromSchedule };
}

export interface StreakWeek {
  weekStart: DayKey;
  workouts: number;
  met: boolean;
  current: boolean;
}

/** The last few weeks against the weekly target, oldest first, ending with the current week. */
export function recentWeeks(params: { sessionDays: readonly DayKey[]; today: DayKey; weekStartsOn: Weekday; targetPerWeek: number; weeks?: number }): StreakWeek[] {
  const target = Number.isFinite(params.targetPerWeek) ? Math.max(1, Math.floor(params.targetPerWeek)) : 3;
  const count = Math.min(12, Math.max(1, Math.floor(params.weeks ?? 5)));
  const currentWeek = startOfWeek(params.today, params.weekStartsOn);
  const counts = new Map<string, number>();
  for (const day of params.sessionDays) {
    if (compareDayKeys(day, params.today) > 0) continue;
    const week = startOfWeek(day, params.weekStartsOn);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  return Array.from({ length: count }, (_, i) => {
    const weekStart = addDays(currentWeek, -7 * (count - 1 - i));
    const workouts = counts.get(weekStart) ?? 0;
    return { weekStart, workouts, met: workouts >= target, current: i === count - 1 };
  });
}

export interface VolumeComparison {
  volumeKg: number;
  previousKg: number;
  /** Percent change against the period before; null when there was nothing to compare with. */
  changePercent: number | null;
  sessions: number;
  workingSets: number;
}

/**
 * Volume lifted in the last `days` days against the `days` before them. With `since` (when the
 * person's history begins), no change is given unless that history covers the whole earlier window:
 * someone who started partway through it would otherwise see a jump that only measures when they
 * began.
 */
export function volumeComparison(sessions: readonly WorkoutSession[], today: DayKey, days: number, since: DayKey | null = null): VolumeComparison {
  const span = Math.max(1, Math.floor(days));
  const from = addDays(today, -(span - 1));
  const previousFrom = addDays(from, -span);
  const covered = since === null || compareDayKeys(since, previousFrom) <= 0;
  let volumeKg = 0;
  let previousKg = 0;
  let count = 0;
  let workingSets = 0;
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const day = sessionDayKey(session);
    if (compareDayKeys(day, today) > 0 || compareDayKeys(day, previousFrom) < 0) continue;
    const summary = summarizeSession(session);
    const volume = Number.isFinite(summary.volumeKg) ? summary.volumeKg : 0;
    if (compareDayKeys(day, from) >= 0) {
      volumeKg += volume;
      count += 1;
      workingSets += summary.workingSets;
    } else previousKg += volume;
  }
  const changePercent = covered && previousKg > 0 ? ((volumeKg - previousKg) / previousKg) * 100 : null;
  return { volumeKg, previousKg, changePercent, sessions: count, workingSets };
}

/**
 * Calendar weeks to chart for a range: all of them, or only those since the person's history began
 * (at least one), so a new account doesn't show a year of empty weeks.
 */
export function chartWeeks(range: ProgressRange, today: DayKey, weekStartsOn: Weekday, since: DayKey | null): number {
  const weeks = rangeWeeks(range);
  if (since === null || compareDayKeys(since, today) > 0) return weeks;
  const elapsed = Math.floor(diffInDays(startOfWeek(since, weekStartsOn), startOfWeek(today, weekStartsOn)) / 7) + 1;
  return Math.max(1, Math.min(weeks, elapsed));
}

/** Total load lifted, short enough for a tile: "42.8 t", "850 kg", "94.4k lb", "1,850 lb". */
export function formatLoad(kg: number, system: UnitSystem): string {
  if (!Number.isFinite(kg)) return '–';
  const value = Math.max(0, kg);
  if (system === 'imperial') {
    const lb = kgToLb(value);
    return Math.round(lb) >= 10_000 ? `${formatNumber(lb / 1000, 1)}k lb` : `${formatNumber(lb)} lb`;
  }
  return Math.round(value) >= 1000 ? `${formatNumber(value / 1000, 1)} t` : `${formatNumber(value)} kg`;
}

/** The same amount for screen readers: "42.8 tonnes", "850 kilograms", "1,850 pounds". */
export function spokenLoad(kg: number, system: UnitSystem): string {
  if (!Number.isFinite(kg)) return 'not available';
  const value = Math.max(0, kg);
  if (system === 'imperial') return `${formatNumber(kgToLb(value))} pounds`;
  return Math.round(value) >= 1000 ? `${formatNumber(value / 1000, 1)} tonnes` : `${formatNumber(value)} kilograms`;
}

/** "+8.4%", "−3.1%", "+250%": one decimal below 100%. */
export function formatPercentChange(percent: number): string {
  if (!Number.isFinite(percent)) return '–';
  const abs = Math.abs(percent);
  const text = formatNumber(abs, abs >= 99.95 ? 0 : 1);
  if (text === '0' || text === '0.0') return '0%';
  return `${percent > 0 ? '+' : '\u2212'}${text}%`;
}

/** Which record a row shows when an exercise set several at once. */
const RECORD_PRIORITY: readonly RecordKind[] = ['maxWeightKg', 'bestE1rmKg', 'maxReps', 'maxDistanceM', 'maxDurationSeconds', 'maxSetVolumeKg'];

/**
 * One row per exercise for records set since `fromIso`: its headline record (heaviest weight before
 * estimated 1RM, reps, distance, time and set volume), newest exercises first.
 */
export function recordRows(events: readonly RecordEvent[], fromIso: string, limit = 5): RecordEvent[] {
  const best = new Map<string, { event: RecordEvent; latest: string }>();
  for (const event of events) {
    if (event.achievedAt < fromIso) continue;
    const current = best.get(event.exerciseId);
    if (!current) {
      best.set(event.exerciseId, { event, latest: event.achievedAt });
      continue;
    }
    const latest = event.achievedAt > current.latest ? event.achievedAt : current.latest;
    const rank = RECORD_PRIORITY.indexOf(event.kind);
    const currentRank = RECORD_PRIORITY.indexOf(current.event.kind);
    // Records only go up, so for the same kind the larger value is also the latest.
    const better = rank < currentRank || (rank === currentRank && event.value > current.event.value);
    best.set(event.exerciseId, { event: better ? event : current.event, latest });
  }
  return [...best.values()]
    .sort((a, b) => b.latest.localeCompare(a.latest) || a.event.exerciseName.localeCompare(b.event.exerciseName))
    .slice(0, Math.max(0, limit))
    .map((x) => x.event);
}

/** Neutral wording for the trend's weekly change; small changes read as steady. */
export function describeRate(kgPerWeek: number | null, system: UnitSystem): string | null {
  if (kgPerWeek === null || !Number.isFinite(kgPerWeek)) return null;
  if (Math.abs(kgPerWeek) < 0.05) return 'Steady over the last 3 weeks';
  const amount = formatWeight(Math.abs(kgPerWeek), system, 1);
  return `${kgPerWeek < 0 ? 'Down' : 'Up'} ${amount} a week`;
}

export interface NutritionAverages {
  loggedDays: number;
  avgKcal: number | null;
  avgProteinG: number | null;
  waterDays: number;
  avgWaterMl: number | null;
}

export function nutritionAverages(
  summaries: ReadonlyMap<DayKey, { nutrients: Nutrients; entries: number }>,
  water: ReadonlyMap<DayKey, number>,
): NutritionAverages {
  let loggedDays = 0;
  let kcal = 0;
  let kcalDays = 0;
  let protein = 0;
  let proteinDays = 0;
  for (const s of summaries.values()) {
    if (s.entries <= 0) continue;
    loggedDays += 1;
    if (s.nutrients.energy_kcal !== undefined) {
      kcal += s.nutrients.energy_kcal;
      kcalDays += 1;
    }
    if (s.nutrients.protein_g !== undefined) {
      protein += s.nutrients.protein_g;
      proteinDays += 1;
    }
  }
  let waterTotal = 0;
  let waterDays = 0;
  for (const ml of water.values()) {
    if (ml <= 0) continue;
    waterTotal += ml;
    waterDays += 1;
  }
  return {
    loggedDays,
    avgKcal: kcalDays > 0 ? kcal / kcalDays : null,
    avgProteinG: proteinDays > 0 ? protein / proteinDays : null,
    waterDays,
    avgWaterMl: waterDays > 0 ? waterTotal / waterDays : null,
  };
}
