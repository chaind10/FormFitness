import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Nutrients } from '@shared/food-model.ts';

import { ErrorState, Section, Skeleton } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { dayStartIso } from '@/features/dashboard/useDashboardData';
import { useActiveTargets } from '@/features/goals/hooks';
import { isMinorAge } from '@/features/goals/logic/targets';
import { useDiarySummaries, useWaterTotals } from '@/features/nutrition/hooks';
import { useProfile } from '@/features/profile/hooks';
import { LogWeightSheet } from '@/features/progress/components/LogWeightSheet';
import {
  ConsistencyCard,
  MuscleBalanceCard,
  NutritionAveragesCard,
  RecordsList,
  StreakCard,
  TrainingCard,
  VolumeCard,
  WeightTrendCard,
} from '@/features/progress/components/ProgressCards';
import { useMeasurements } from '@/features/progress/hooks';
import {
  chartWeeks,
  describeWeightChange,
  nutritionAverages,
  planWeeks,
  PROGRESS_RANGES,
  RANGE_LABELS,
  RANGE_NAMES,
  RANGE_PERIODS,
  rangeDays,
  rangeStart,
  recentWeeks,
  recordRows,
  scheduledPerWeekday,
  TREND_LEAD_IN_DAYS,
  volumeComparison,
  weightChangeKg,
  weightPoints,
  workoutConsistency,
  type ProgressRange,
} from '@/features/progress/logic/overview';
import { groupSetsInRange, sessionDayKey, weeklyStreak, weeklyVolume } from '@/features/progress/logic/progress';
import { useRoutines, useSessions } from '@/features/workouts/hooks';
import { recordHistory } from '@/features/workouts/logic/records';
import type { WorkoutSession } from '@/features/workouts/types';
import { useData } from '@/services/data/DataProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { addDays, ageOn, compareDayKeys, toDayKey, type DayKey, type Weekday } from '@/utils/dates';

const NUTRITION_DAYS = 7;
const RECORD_ROWS = 5;
const EMPTY_SESSIONS: readonly WorkoutSession[] = [];
const EMPTY_SUMMARIES: ReadonlyMap<DayKey, { nutrients: Nutrients; entries: number }> = new Map();
const EMPTY_WATER: ReadonlyMap<DayKey, number> = new Map();

export default function ProgressScreen() {
  const today = toDayKey();
  const [range, setRange] = useState<ProgressRange>('month');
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
  const routines = useRoutines();
  const nutritionFrom = addDays(today, -NUTRITION_DAYS);
  const summaries = useDiarySummaries(nutritionFrom, addDays(today, -1));
  const water = useWaterTotals(nutritionFrom, addDays(today, -1));

  // The React Compiler memoizes these derivations; no manual useMemo needed.
  const weight = weightPoints(measurements.data ?? [], from, unitSystem);
  const latestTrendKg = weight.trend[weight.trend.length - 1]?.trendKg ?? null;
  const changeText = describeWeightChange(weightChangeKg(weight.trend, from), range, unitSystem);

  const allSessions = sessions.data ?? EMPTY_SESSIONS;
  const sessionDays = allSessions.map(sessionDayKey);
  // Same rule as the Today screen, so both show the same streak.
  const workoutTarget = targets.data?.workoutsPerWeek ?? p?.trainingDaysPerWeek ?? 3;
  // Weeks before the person started aren't counted against them.
  const joined = p?.createdAt ? toDayKey(new Date(p.createdAt)) : null;
  const firstSession = sessionDays.reduce<DayKey | null>((min, d) => (min === null || compareDayKeys(d, min) < 0 ? d : min), null);
  const since = joined && firstSession ? (compareDayKeys(firstSession, joined) < 0 ? firstSession : joined) : (joined ?? firstSession);
  const consistency = workoutConsistency({
    sessionDays,
    today,
    weekStartsOn,
    weeks: planWeeks(range),
    targetPerWeek: workoutTarget,
    scheduled: scheduledPerWeekday(routines.data ?? []),
    since,
  });
  const streakWeeks = weeklyStreak({ today, weekStartsOn, sessionDays, targetPerWeek: workoutTarget });
  const lastWeeks = recentWeeks({ sessionDays, today, weekStartsOn, targetPerWeek: workoutTarget });
  const volume = volumeComparison(allSessions, today, rangeDays(range), since);
  const trainingWeeks = weeklyVolume({ sessions: allSessions, today, weekStartsOn, weeks: chartWeeks(range, today, weekStartsOn, since) });
  const muscleSets = groupSetsInRange(allSessions, from, today);
  const records = recordRows(recordHistory(allSessions), dayStartIso(from), RECORD_ROWS);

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
      <TabHeader title="Progress." subtitle="Your hard work is adding up." />
      <SegmentedControl
        tone="accent"
        accessibilityLabel="Time range"
        value={range}
        onChange={setRange}
        options={PROGRESS_RANGES.map((r) => ({ value: r, label: RANGE_LABELS[r], accessibilityLabel: RANGE_NAMES[r] }))}
        testID="progress-range"
      />

      {measurements.isPending || profile.isPending ? (
        <Skeleton height={280} radius={RADII.card} />
      ) : measurements.isError ? (
        <ErrorState message="Your measurements could not be loaded." onRetry={() => void measurements.refetch()} />
      ) : (
        <WeightTrendCard
          points={weight.points}
          latestTrendKg={latestTrendKg}
          changeText={changeText}
          unitSystem={unitSystem}
          hideWeight={hideWeight}
          isMinor={isMinor}
          onLog={() => setLogOpen(true)}
        />
      )}

      {sessions.isPending ? (
        <View style={styles.stack}>
          <View style={styles.tiles}>
            <Skeleton height={196} radius={RADII.card} style={styles.flex} />
            <Skeleton height={196} radius={RADII.card} style={styles.flex} />
          </View>
          <Skeleton height={96} radius={RADII.card} />
        </View>
      ) : sessions.isError ? (
        <ErrorState message="Your workouts could not be loaded." onRetry={() => void sessions.refetch()} />
      ) : (
        <>
          <View style={styles.tiles}>
            <ConsistencyCard consistency={consistency} />
            <StreakCard streakWeeks={streakWeeks} weeks={lastWeeks} target={Math.max(1, Math.floor(workoutTarget))} />
          </View>
          <VolumeCard comparison={volume} unitSystem={unitSystem} period={RANGE_PERIODS[range]} />
          <Section title="Personal records" testID="records-section">
            <RecordsList rows={records} unitSystem={unitSystem} hideWeight={hideWeight} />
          </Section>
          <Section title="Training details" testID="training-section">
            <View style={styles.stack}>
              <TrainingCard weeks={trainingWeeks} totals={volume} unitSystem={unitSystem} showChart={range !== 'week'} />
              <MuscleBalanceCard sets={muscleSets} title={`Muscles trained, ${RANGE_NAMES[range].toLowerCase()}`} />
            </View>
          </Section>
        </>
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
  stack: { gap: SPACING.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  flex: { flex: 1 },
});
