/**
 * Progress analytics: weekly consistency, streaks, body-weight trend and training volume.
 */

import { MUSCLE_GROUP_OF, type Muscle, type MuscleGroup } from '@/features/exercises/types';
import { emptyGroupSets, summarizeSession } from '@/features/workouts/logic/performance';
import type { WorkoutSession } from '@/features/workouts/types';
import {
  addDays,
  compareDayKeys,
  diffInDays,
  startOfWeek,
  toDayKey,
  weekDays,
  weekdayOf,
  type DayKey,
  type Weekday,
} from '@/utils/dates';

export type ConsistencyStatus = 'completed' | 'planned' | 'rest';

export interface ConsistencyDay {
  dayKey: DayKey;
  weekday: Weekday;
  isToday: boolean;
  isFuture: boolean;
  completed: boolean;
  planned: boolean;
  /** Completed wins; a planned-but-missed past day is still just "planned" (never a failure state). */
  status: ConsistencyStatus;
}

export function weekConsistency(params: {
  today: DayKey;
  weekStartsOn: Weekday;
  completedDays: ReadonlySet<string>;
  plannedWeekdays: ReadonlySet<Weekday>;
}): ConsistencyDay[] {
  return weekDays(params.today, params.weekStartsOn).map((dayKey) => {
    const weekday = weekdayOf(dayKey);
    const completed = params.completedDays.has(dayKey);
    const planned = params.plannedWeekdays.has(weekday);
    return {
      dayKey,
      weekday,
      isToday: dayKey === params.today,
      isFuture: compareDayKeys(dayKey, params.today) > 0,
      completed,
      planned,
      status: completed ? 'completed' : planned ? 'planned' : 'rest',
    };
  });
}

export function sessionDayKey(session: Pick<WorkoutSession, 'startedAt'>): DayKey {
  return toDayKey(new Date(session.startedAt));
}

/**
 * Consecutive weeks meeting the weekly workout target. The current week extends the streak once
 * the target is met, but an unfinished current week never breaks it.
 */
export function weeklyStreak(params: {
  today: DayKey;
  weekStartsOn: Weekday;
  sessionDays: readonly DayKey[];
  targetPerWeek: number;
}): number {
  const target = Math.max(1, Math.floor(params.targetPerWeek));
  const counts = new Map<string, number>();
  for (const day of params.sessionDays) {
    const week = startOfWeek(day, params.weekStartsOn);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  let week = startOfWeek(params.today, params.weekStartsOn);
  let streak = 0;
  if ((counts.get(week) ?? 0) >= target) streak += 1;
  week = addDays(week, -7);
  for (let i = 0; i < 520; i += 1) {
    if ((counts.get(week) ?? 0) < target) break;
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

/** Number of consecutive calendar days with at least one workout, ending today or yesterday. */
export function consecutiveTrainingDays(today: DayKey, sessionDays: readonly DayKey[]): number {
  const set = new Set(sessionDays);
  let day = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(day) && count < 366) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

export interface WeightEntry {
  dayKey: DayKey;
  weightKg: number;
}

export interface TrendPoint {
  dayKey: DayKey;
  weightKg: number;
  trendKg: number;
}

/**
 * Exponentially weighted moving average that smooths day-to-day water fluctuations. Gaps between
 * weigh-ins are handled by compounding the smoothing factor over the missed days.
 */
export function weightTrend(entries: readonly WeightEntry[], alpha = 0.1): TrendPoint[] {
  const byDay = new Map<string, number[]>();
  for (const e of entries) {
    if (!Number.isFinite(e.weightKg) || e.weightKg <= 0) continue;
    const list = byDay.get(e.dayKey) ?? [];
    list.push(e.weightKg);
    byDay.set(e.dayKey, list);
  }
  const days = [...byDay.keys()].sort() as DayKey[];
  const out: TrendPoint[] = [];
  let trend: number | null = null;
  let prevDay: DayKey | null = null;
  for (const day of days) {
    const values = byDay.get(day)!;
    const weight = values.reduce((a, b) => a + b, 0) / values.length;
    if (trend === null || prevDay === null) {
      trend = weight;
    } else {
      const gap = Math.max(1, diffInDays(prevDay, day));
      const effective = 1 - (1 - alpha) ** gap;
      trend = trend + effective * (weight - trend);
    }
    out.push({ dayKey: day, weightKg: Math.round(weight * 100) / 100, trendKg: Math.round(trend * 100) / 100 });
    prevDay = day;
  }
  return out;
}

/**
 * Average weekly change of the trend over the last `windowDays`. Returns null with too little data
 * (fewer than 4 weigh-ins or less than 10 days of history), so no rate is ever invented.
 */
export function weeklyTrendRate(points: readonly TrendPoint[], today: DayKey, windowDays = 21): number | null {
  const from = addDays(today, -windowDays);
  const recent = points.filter((p) => compareDayKeys(p.dayKey, from) >= 0 && compareDayKeys(p.dayKey, today) <= 0);
  if (recent.length < 4) return null;
  const first = recent[0]!;
  const last = recent[recent.length - 1]!;
  const span = diffInDays(first.dayKey, last.dayKey);
  if (span < 10) return null;
  return ((last.trendKg - first.trendKg) / span) * 7;
}

export interface WeeklyVolumePoint {
  weekStart: DayKey;
  volumeKg: number;
  sessions: number;
  workingSets: number;
}

export function weeklyVolume(params: {
  sessions: readonly WorkoutSession[];
  today: DayKey;
  weekStartsOn: Weekday;
  weeks: number;
}): WeeklyVolumePoint[] {
  const weeks = Math.min(104, Math.max(1, Math.floor(params.weeks)));
  const currentWeek = startOfWeek(params.today, params.weekStartsOn);
  const points: WeeklyVolumePoint[] = Array.from({ length: weeks }, (_, i) => ({
    weekStart: addDays(currentWeek, -7 * (weeks - 1 - i)),
    volumeKg: 0,
    sessions: 0,
    workingSets: 0,
  }));
  const index = new Map(points.map((p, i) => [p.weekStart as string, i]));
  for (const session of params.sessions) {
    if (session.status !== 'completed') continue;
    const week = startOfWeek(sessionDayKey(session), params.weekStartsOn);
    const i = index.get(week);
    if (i === undefined) continue;
    const s = summarizeSession(session);
    const p = points[i]!;
    p.volumeKg = Math.round((p.volumeKg + s.volumeKg) * 10) / 10;
    p.sessions += 1;
    p.workingSets += s.workingSets;
  }
  return points;
}

/** Working sets per muscle across sessions within [from, to]. */
export function muscleSetsInRange(sessions: readonly WorkoutSession[], from: DayKey, to: DayKey): Partial<Record<Muscle, number>> {
  const totals: Partial<Record<Muscle, number>> = {};
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const day = sessionDayKey(session);
    if (compareDayKeys(day, from) < 0 || compareDayKeys(day, to) > 0) continue;
    const s = summarizeSession(session);
    for (const [muscle, sets] of Object.entries(s.muscleSets) as [Muscle, number][]) {
      totals[muscle] = (totals[muscle] ?? 0) + sets;
    }
  }
  return totals;
}

/** Working sets per muscle group across completed sessions within [from, to]; see `SessionSummary.groupSets`. */
export function groupSetsInRange(sessions: readonly WorkoutSession[], from: DayKey, to: DayKey): Record<MuscleGroup, number> {
  const out = emptyGroupSets();
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const day = sessionDayKey(session);
    if (compareDayKeys(day, from) < 0 || compareDayKeys(day, to) > 0) continue;
    const groups = summarizeSession(session).groupSets;
    for (const group of Object.keys(out) as MuscleGroup[]) out[group] += groups[group];
  }
  return out;
}

export interface PatternBalance {
  pushSets: number;
  pullSets: number;
  lowerSets: number;
  upperSets: number;
}

const PUSH = new Set(['horizontal_push', 'vertical_push']);
const PULL = new Set(['horizontal_pull', 'vertical_pull']);
const LOWER = new Set(['squat', 'hinge', 'lunge']);

export function patternBalance(sessions: readonly WorkoutSession[], from: DayKey, to: DayKey): PatternBalance {
  const balance: PatternBalance = { pushSets: 0, pullSets: 0, lowerSets: 0, upperSets: 0 };
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const day = sessionDayKey(session);
    if (compareDayKeys(day, from) < 0 || compareDayKeys(day, to) > 0) continue;
    for (const exercise of session.exercises) {
      if (exercise.skipped || exercise.snapshot.category === 'cardio') continue;
      const working = exercise.sets.filter((s) => s.completedAt !== null && s.setType !== 'warmup').length;
      const pattern = exercise.snapshot.movementPattern;
      if (PUSH.has(pattern)) balance.pushSets += working;
      if (PULL.has(pattern)) balance.pullSets += working;
      const isLower =
        LOWER.has(pattern) || exercise.snapshot.primaryMuscles.some((m) => MUSCLE_GROUP_OF[m] === 'legs');
      if (isLower) balance.lowerSets += working;
      else balance.upperSets += working;
    }
  }
  return balance;
}
