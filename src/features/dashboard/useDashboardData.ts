/**
 * Everything the Today screen and Coach need, derived from local data. Each query is small and
 * cached; derived values are memoised so the dashboard stays cheap to re-render.
 */
import { useMemo } from 'react';

import { generateInsights, type DayNutrition, type Insight, type InsightContext } from '@/features/ai-coach/logic/insights';
import { useActiveTargets } from '@/features/goals/hooks';
import { isMinorAge } from '@/features/goals/logic/targets';
import { useDiaryDay, useDiarySummaries, useWaterDay, useWaterTotals } from '@/features/nutrition/hooks';
import { sumNutrients } from '@/features/nutrition/logic/nutrients';
import { useProfile } from '@/features/profile/hooks';
import { useMeasurements } from '@/features/progress/hooks';
import {
  consecutiveTrainingDays,
  patternBalance,
  sessionDayKey,
  weekConsistency,
  weeklyStreak,
  weeklyTrendRate,
  weightTrend,
} from '@/features/progress/logic/progress';
import { useRoutines, useSessions } from '@/features/workouts/hooks';
import { nextPlanned } from '@/features/workouts/programs';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { addDays, ageOn, dayKeyToDate, startOfWeek, toDayKey, weekdayOf, type DayKey, type Weekday } from '@/utils/dates';

/** How far back streaks and insights look. */
export const HISTORY_DAYS = 182;

export function dayStartIso(day: DayKey): string {
  return dayKeyToDate(day).toISOString();
}

export function plannedWeekdays(routines: readonly Routine[]): Set<Weekday> {
  const out = new Set<Weekday>();
  for (const r of routines) if (!r.archivedAt) for (const d of r.scheduledWeekdays) out.add(d);
  return out;
}

/** The first routine planned for today that hasn't been done today. */
export function routineForToday(routines: readonly Routine[], sessionsToday: readonly WorkoutSession[], today: DayKey): Routine | null {
  const weekday = weekdayOf(today);
  const done = new Set(sessionsToday.map((s) => s.routineId).filter(Boolean));
  return routines.find((r) => !r.archivedAt && r.scheduledWeekdays.includes(weekday) && !done.has(r.id)) ?? null;
}

export function useDashboardData(today: DayKey = toDayKey()) {
  const profile = useProfile();
  const targets = useActiveTargets(today);
  const diary = useDiaryDay(today);
  const water = useWaterDay(today);
  const routines = useRoutines();
  const historyFrom = addDays(today, -HISTORY_DAYS);
  const sessions = useSessions({ from: dayStartIso(historyFrom) });
  const weekAgo = addDays(today, -7);
  const pastNutrition = useDiarySummaries(weekAgo, addDays(today, -1));
  const pastWater = useWaterTotals(weekAgo, addDays(today, -1));
  const measurements = useMeasurements({ from: addDays(today, -90) });

  const p = profile.data;
  const weekStartsOn = (p?.weekStartsOn ?? 1) as Weekday;

  const derived = useMemo(() => {
    const allSessions = sessions.data ?? [];
    const sessionDays = allSessions.map(sessionDayKey);
    const sessionsToday = allSessions.filter((s) => sessionDayKey(s) === today);
    const weekStart = startOfWeek(today, weekStartsOn);
    const sessionsThisWeek = allSessions.filter((s) => sessionDayKey(s) >= weekStart && sessionDayKey(s) <= today).length;
    const workoutTarget = targets.data?.workoutsPerWeek ?? p?.trainingDaysPerWeek ?? 3;
    const planned = plannedWeekdays(routines.data ?? []);
    const week = weekConsistency({ today, weekStartsOn, completedDays: new Set(sessionDays), plannedWeekdays: planned });
    const streak = weeklyStreak({ today, weekStartsOn, sessionDays, targetPerWeek: workoutTarget });
    const todayNutrients = sumNutrients((diary.data ?? []).map((e) => e.nutrients)).totals;
    const waterMl = (water.data ?? []).reduce((t, w) => t + w.amountMl, 0);
    const weights = (measurements.data ?? []).filter((m) => m.weightKg !== null).map((m) => ({ dayKey: m.dayKey, weightKg: m.weightKg! }));
    const trend = weightTrend(weights);
    return {
      sessionDays,
      sessionsToday,
      sessionsThisWeek,
      workoutTarget,
      week,
      streak,
      todayNutrients,
      waterMl,
      entriesToday: diary.data?.length ?? 0,
      trend,
      todaysRoutine: routineForToday(routines.data ?? [], sessionsToday, today),
      nextWorkout: nextPlanned(routines.data ?? [], today),
    };
  }, [sessions.data, today, weekStartsOn, targets.data, p?.trainingDaysPerWeek, routines.data, diary.data, water.data, measurements.data]);

  const insightContext = useMemo((): InsightContext | null => {
    if (!p) return null;
    const t = targets.data;
    const recentDays: DayNutrition[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const day = addDays(today, -i);
      const n = pastNutrition.data?.get(day);
      recentDays.push({
        dayKey: day,
        entries: n?.entries ?? 0,
        caloriesKcal: n?.nutrients.energy_kcal ?? null,
        proteinG: n?.nutrients.protein_g ?? null,
        waterMl: pastWater.data?.get(day) ?? 0,
      });
    }
    const all = sessions.data ?? [];
    const countSince = (days: number) => all.filter((s) => sessionDayKey(s) > addDays(today, -days)).length;
    const lastTrend = derived.trend[derived.trend.length - 1];
    return {
      today,
      isMinor: isMinorAge(p.dateOfBirth ? ageOn(p.dateOfBirth, today) : null),
      goal: p.primaryGoal,
      hideWeight: p.privacy.hideWeight,
      hideCalories: p.privacy.hideCalories,
      targets: {
        caloriesKcal: t?.caloriesKcal ?? null,
        proteinG: t?.proteinG ?? null,
        waterMl: t?.waterMl ?? null,
        workoutsPerWeek: t?.workoutsPerWeek ?? null,
        trackCalories: t?.trackCalories ?? false,
        trackMacros: t?.trackMacros ?? false,
        trackWater: t?.trackWater ?? false,
      },
      recentDays,
      sessionsLast28Days: countSince(28),
      sessionsLast14Days: countSince(14),
      balanceLast14Days: patternBalance(all, addDays(today, -13), today),
      weeklyStreak: derived.streak,
      consecutiveTrainingDays: consecutiveTrainingDays(today, derived.sessionDays),
      weightRateKgPerWeek: weeklyTrendRate(derived.trend, today),
      latestTrendKg: lastTrend?.trendKg ?? null,
    };
  }, [p, targets.data, pastNutrition.data, pastWater.data, sessions.data, derived, today]);

  const insights: Insight[] = useMemo(() => (insightContext ? generateInsights(insightContext) : []), [insightContext]);

  return {
    today,
    profile,
    targets,
    diary,
    water,
    routines,
    sessions,
    measurements,
    ...derived,
    insightContext,
    insights,
    insight: insights[0] ?? null,
    loading: profile.isPending || targets.isPending || diary.isPending || water.isPending,
  };
}
