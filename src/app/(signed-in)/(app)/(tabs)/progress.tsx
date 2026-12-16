import { Scale } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Nutrients } from '@shared/food-model.ts';

import { ErrorState, Skeleton } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { dayStartIso } from '@/features/dashboard/useDashboardData';
import { useActiveTargets } from '@/features/goals/hooks';
import { isMinorAge } from '@/features/goals/logic/targets';
import { useDiarySummaries, useWaterTotals } from '@/features/nutrition/hooks';
import { useProfile } from '@/features/profile/hooks';
import { LogWeightSheet } from '@/features/progress/components/LogWeightSheet';
import { MuscleBalanceCard, NutritionAveragesCard, RecordsCard, TrainingCard, WeightCard } from '@/features/progress/components/ProgressCards';
import { useMeasurements } from '@/features/progress/hooks';
import {
  describeRate,
  nutritionAverages,
  PROGRESS_RANGES,
  RANGE_LABELS,
  rangeStart,
  rangeWeeks,
  TREND_LEAD_IN_DAYS,
  weightPoints,
  type ProgressRange,
} from '@/features/progress/logic/overview';
import { groupMuscleSets, muscleSetsInRange, sessionDayKey, weeklyStreak, weeklyTrendRate, weeklyVolume } from '@/features/progress/logic/progress';
import { useSessions } from '@/features/workouts/hooks';
import type { WorkoutSession } from '@/features/workouts/types';
import { recordHistory } from '@/features/workouts/logic/records';
import { useData } from '@/services/data/DataProvider';
import { SPACING } from '@/theme/tokens';
import { addDays, ageOn, toDayKey, type DayKey, type Weekday } from '@/utils/dates';

const NUTRITION_DAYS = 7;
const RECENT_RECORDS = 8;
const EMPTY_SESSIONS: readonly WorkoutSession[] = [];
const EMPTY_SUMMARIES: ReadonlyMap<DayKey, { nutrients: Nutrients; entries: number }> = new Map();
const EMPTY_WATER: ReadonlyMap<DayKey, number> = new Map();

export default function ProgressScreen() {
  const today = toDayKey();
  const [range, setRange] = useState<ProgressRange>('quarter');
  const [logOpen, setLogOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { syncNow } = useData();
  const profile = useProfile();
  const targets = useActiveTargets(today);
  const p = profile.data;
  const unitSystem = p?.unitSystem ?? 'metric';
  const weekStartsOn = (p?.weekStartsOn ?? 1) as Weekday;
  const hideWeight = p?.privacy.hideWeight ?? false;
  const hideCalories = p?.privacy.hideCalories ?? false;
  const isMinor = isMinorAge(p?.dateOfBirth ? ageOn(p.dateOfBirth, today) : null);

  const from = rangeStart(range, today);
  const measurements = useMeasurements({ from: addDays(from, -TREND_LEAD_IN_DAYS) });
  // Records are judged against everything before them, so they need the full history.
  const sessions = useSessions();
  const nutritionFrom = addDays(today, -NUTRITION_DAYS);
  const summaries = useDiarySummaries(nutritionFrom, addDays(today, -1));
  const water = useWaterTotals(nutritionFrom, addDays(today, -1));

  // The React Compiler memoizes these derivations; no manual useMemo needed.
  const weight = weightPoints(measurements.data ?? [], from, unitSystem);
  const latestTrendKg = weight.trend[weight.trend.length - 1]?.trendKg ?? null;
  const rateText = describeRate(weeklyTrendRate(weight.trend, today), unitSystem);

  const allSessions = sessions.data ?? EMPTY_SESSIONS;
  const trainingWeeks = weeklyVolume({ sessions: allSessions, today, weekStartsOn, weeks: rangeWeeks(range) });
  // Same rule as the Today screen, so both show the same streak.
  const workoutTarget = targets.data?.workoutsPerWeek ?? p?.trainingDaysPerWeek ?? 3;
  const streakWeeks = weeklyStreak({ today, weekStartsOn, sessionDays: allSessions.map(sessionDayKey), targetPerWeek: workoutTarget });
  const muscleSets = groupMuscleSets(muscleSetsInRange(allSessions, from, today));
  const fromIso = dayStartIso(from);
  const records = recordHistory(allSessions)
    .filter((r) => r.achievedAt >= fromIso)
    .slice(0, RECENT_RECORDS);

  const averages = nutritionAverages(summaries.data ?? EMPTY_SUMMARIES, water.data ?? EMPTY_WATER);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await Promise.all([profile.refetch(), targets.refetch(), measurements.refetch(), sessions.refetch(), summaries.refetch(), water.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} testID="progress-screen">
      <TabHeader
        title="Progress"
        actions={<IconButton icon={Scale} accessibilityLabel="Log weight" onPress={() => setLogOpen(true)} testID="header-log-weight" />}
      />
      <SegmentedControl
        accessibilityLabel="Time range"
        value={range}
        onChange={setRange}
        options={PROGRESS_RANGES.map((r) => ({ value: r, label: RANGE_LABELS[r] }))}
        testID="progress-range"
      />

      {measurements.isPending || profile.isPending ? (
        <Skeleton height={260} radius={16} />
      ) : measurements.isError ? (
        <ErrorState message="Your measurements could not be loaded." onRetry={() => void measurements.refetch()} />
      ) : (
        <WeightCard
          points={weight.points}
          latestTrendKg={latestTrendKg}
          rateText={rateText}
          unitSystem={unitSystem}
          hideWeight={hideWeight}
          isMinor={isMinor}
          onLog={() => setLogOpen(true)}
        />
      )}

      {sessions.isPending ? (
        <View style={styles.stack}>
          <Skeleton height={260} radius={16} />
          <Skeleton height={200} radius={16} />
        </View>
      ) : sessions.isError ? (
        <ErrorState message="Your workouts could not be loaded." onRetry={() => void sessions.refetch()} />
      ) : (
        <View style={styles.stack}>
          <TrainingCard weeks={trainingWeeks} unitSystem={unitSystem} streakWeeks={streakWeeks} />
          <MuscleBalanceCard sets={muscleSets} title={`Muscles trained, ${RANGE_LABELS[range]}`} />
          <RecordsCard records={records} unitSystem={unitSystem} hideWeight={hideWeight} />
        </View>
      )}

      {summaries.isPending || water.isPending ? null : (
        <NutritionAveragesCard averages={averages} days={NUTRITION_DAYS} hideCalories={hideCalories} unitSystem={unitSystem} />
      )}

      <LogWeightSheet
        visible={logOpen}
        onClose={() => setLogOpen(false)}
        today={today}
        unitSystem={unitSystem}
        lastKg={weight.trend[weight.trend.length - 1]?.weightKg ?? null}
        hideValues={hideWeight}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.section },
});
