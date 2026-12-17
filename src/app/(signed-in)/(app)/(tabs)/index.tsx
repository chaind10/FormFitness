import { router } from 'expo-router';
import { SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { InsightCard } from '@/features/dashboard/components/InsightCard';
import { buildRings, NutritionRings } from '@/features/dashboard/components/NutritionRings';
import { TodayWorkoutCard } from '@/features/dashboard/components/TodayWorkoutCard';
import { WeekCard } from '@/features/dashboard/components/WeekCard';
import { DashboardWidgets } from '@/features/dashboard/components/Widgets';
import { useDashboardData } from '@/features/dashboard/useDashboardData';
import { isMinorAge } from '@/features/goals/logic/targets';
import { mealForTime } from '@/features/nutrition/logic/meals';
import { quickWaterAmounts, useQuickWater } from '@/features/nutrition/useQuickWater';
import { goalTag } from '@/features/profile/labels';
import { firstName } from '@/features/profile/types';
import { useData } from '@/services/data/DataProvider';
import { SPACING } from '@/theme/tokens';
import { ageOn, formatDayMedium, greetingFor, toDayKey } from '@/utils/dates';
import { formatVolume } from '@/utils/units';

export default function TodayScreen() {
  const [today, setToday] = useState(toDayKey());
  const data = useDashboardData(today);
  const { syncNow } = useData();
  const [refreshing, setRefreshing] = useState(false);
  const profile = data.profile.data;
  const water = useQuickWater(today, profile?.unitSystem ?? 'metric');

  const refresh = async () => {
    setRefreshing(true);
    setToday(toDayKey());
    try {
      await syncNow();
      await Promise.all([data.profile.refetch(), data.diary.refetch(), data.water.refetch(), data.sessions.refetch(), data.targets.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  if (data.profile.isError) return <ErrorState onRetry={() => void data.profile.refetch()} />;

  const now = new Date();
  const rings = profile
    ? buildRings({
        caloriesKcal: data.todayNutrients.energy_kcal ?? 0,
        proteinG: data.todayNutrients.protein_g ?? 0,
        waterMl: data.waterMl,
        targets: data.targets.data ?? null,
        hideCalories: profile.privacy.hideCalories,
        unitSystem: profile.unitSystem,
      })
    : null;
  const quickAmount = quickWaterAmounts(profile?.unitSystem ?? 'metric')[0]!;
  const meal = mealForTime(profile?.mealSlots ?? [], now);

  const unitSystem = profile?.unitSystem ?? 'metric';
  const tag = profile
    ? goalTag(profile.primaryGoal, {
        isMinor: isMinorAge(profile.dateOfBirth ? ageOn(profile.dateOfBirth, today) : null),
        hideCalories: profile.privacy.hideCalories,
        hideWeight: profile.privacy.hideWeight,
      })
    : null;

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} contentStyle={styles.content} testID="today-screen">
      <TabHeader title={greetingFor(now, firstName(profile?.displayName))} subtitle={[formatDayMedium(today), tag].filter(Boolean).join(' · ')} />

      {data.loading || !rings ? (
        <Skeleton height={250} radius={16} />
      ) : (
        <NutritionRings
          rings={rings}
          emptyDay={data.entriesToday === 0 && data.waterMl === 0}
          actions={
            <>
              <Button
                label="+ Water"
                variant="tonal"
                tone="hydration"
                size="compact"
                loading={water.pending}
                accessibilityLabel={`Add ${formatVolume(quickAmount, unitSystem)} of water`}
                onPress={() => void water.log(quickAmount)}
                style={styles.flex}
                testID="quick-water"
              />
              <Button
                label="+ Food"
                variant="tonal"
                size="compact"
                accessibilityLabel="Log food"
                onPress={() => router.push({ pathname: '/food/search', params: { meal, day: today } })}
                style={styles.flex}
                testID="quick-log-food"
              />
            </>
          }
        />
      )}

      {data.sessions.isPending || data.routines.isPending ? (
        <Skeleton height={180} radius={16} />
      ) : (
        <TodayWorkoutCard routine={data.todaysRoutine} completedToday={data.sessionsToday} next={data.nextWorkout} today={today} />
      )}
      <WeekCard days={data.week} done={data.sessionsThisWeek} target={data.workoutTarget} streakWeeks={data.streak} />

      {data.insight ? <InsightCard insight={data.insight} /> : null}

      {profile ? (
        <View style={styles.section}>
          <DashboardWidgets data={{ today, profile, sessions: data.sessions.data ?? [], diary: data.diary.data ?? [] }} />
          <Button
            label="Customize Today"
            icon={SlidersHorizontal}
            variant="ghost"
            size="compact"
            onPress={() => router.push('/profile/dashboard')}
            style={styles.center}
            testID="customize-today"
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.md },
  flex: { flex: 1 },
  center: { alignSelf: 'center' },
  section: { gap: SPACING.md },
});
