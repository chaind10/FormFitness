import { router } from 'expo-router';
import { Dumbbell, EyeOff, Medal, Ruler, Scale, Trophy } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarChart, type BarDatum } from '@/components/charts/BarChart';
import { LineChart, type LinePoint } from '@/components/charts/LineChart';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/controls';
import { Divider, EmptyState, ListRow, StatTile } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUPS, type MuscleGroup } from '@/features/exercises/types';
import type { NutritionAverages } from '@/features/progress/logic/overview';
import type { WeeklyVolumePoint } from '@/features/progress/logic/progress';
import { formatRecordValue } from '@/features/workouts/format';
import { RECORD_LABELS } from '@/features/workouts/logic/performance';
import type { RecordEvent } from '@/features/workouts/logic/records';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatDayShort, relativeDayLabel, toDayKey } from '@/utils/dates';
import { formatNumber, formatVolume, formatWeight, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

function CardTitle({ icon: Icon, title, right }: { icon: typeof Scale; title: string; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.titleRow}>
      <Icon size={20} color={colors.textSecondary} />
      <Text variant="cardTitle" style={styles.flex} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

function HiddenMark() {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel="Weight numbers are hidden in your privacy settings">
      <EyeOff size={18} color={colors.textSecondary} />
    </View>
  );
}

export function WeightCard({
  points,
  latestTrendKg,
  rateText,
  unitSystem,
  hideWeight,
  isMinor,
  onLog,
}: {
  points: readonly LinePoint[];
  latestTrendKg: number | null;
  rateText: string | null;
  unitSystem: UnitSystem;
  hideWeight: boolean;
  isMinor: boolean;
  onLog: () => void;
}) {
  const unit = weightUnitLabel(unitSystem);
  return (
    <Card style={styles.card} testID="weight-card">
      <CardTitle
        icon={Scale}
        title="Body weight"
        right={hideWeight ? <HiddenMark /> : null}
      />
      {points.length === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Log your weight to see a trend. Day-to-day changes are mostly water; the trend line smooths them out.
        </Text>
      ) : (
        <>
          {!hideWeight && latestTrendKg !== null ? (
            <View style={styles.headline}>
              <Text variant="title" tabular>
                {formatNumber(weightFromKg(latestTrendKg, unitSystem), 1)}
                <Text variant="body" color="textSecondary">{` ${unit} trend`}</Text>
              </Text>
              {rateText && !isMinor ? (
                <Text variant="supporting" color="textSecondary" testID="weight-rate">
                  {rateText}
                </Text>
              ) : null}
            </View>
          ) : null}
          {points.length >= 2 ? (
            <LineChart
              points={points}
              formatY={(v) => `${formatNumber(v, 1)} ${unit}`}
              tone="progress"
              hideValues={hideWeight}
              accessibilityLabel={hideWeight ? 'Weight trend chart. Numbers are hidden.' : `Weight trend chart with ${points.length} weigh-ins`}
              testID="weight-chart"
            />
          ) : (
            <Text variant="supporting" color="textSecondary">
              One more weigh-in and the trend appears.
            </Text>
          )}
          {isMinor ? (
            <Text variant="meta" color="textTertiary">
              While you are still growing, weight going up is normal and healthy. Focus on strength, energy and sleep.
            </Text>
          ) : null}
        </>
      )}
      <View style={styles.actions}>
        <Button label="Log weight" icon={Scale} variant="secondary" size="compact" onPress={onLog} style={styles.action} testID="log-weight" />
        <Button label="Measurements" icon={Ruler} variant="outline" size="compact" onPress={() => router.push('/progress/measurements')} style={styles.action} testID="open-measurements" />
      </View>
    </Card>
  );
}

export function TrainingCard({ weeks, unitSystem, streakWeeks }: { weeks: readonly WeeklyVolumePoint[]; unitSystem: UnitSystem; streakWeeks: number }) {
  const sessions = weeks.reduce((t, w) => t + w.sessions, 0);
  const sets = weeks.reduce((t, w) => t + w.workingSets, 0);
  const volume = weeks.reduce((t, w) => t + w.volumeKg, 0);
  const today = toDayKey();
  const data: BarDatum[] = weeks.map((w) => ({
    key: w.weekStart,
    label: formatDayShort(w.weekStart),
    value: Math.round(weightFromKg(w.volumeKg, unitSystem)),
    valueText: `${formatWeight(w.volumeKg, unitSystem, 0)} · ${w.sessions} ${w.sessions === 1 ? 'workout' : 'workouts'}`,
    accessibilityLabel: `Week of ${relativeDayLabel(w.weekStart, today)}: ${formatWeight(w.volumeKg, unitSystem, 0)} lifted in ${w.sessions} ${w.sessions === 1 ? 'workout' : 'workouts'}`,
  }));
  return (
    <Card style={styles.card} testID="training-card">
      <CardTitle icon={Dumbbell} title="Training" />
      <View style={styles.tiles}>
        <StatTile label="Workouts" value={formatNumber(sessions)} plain />
        <StatTile label="Working sets" value={formatNumber(sets)} plain />
        <StatTile label="Streak" value={formatNumber(streakWeeks)} unit={streakWeeks === 1 ? 'week' : 'weeks'} tone="motivation" plain />
      </View>
      {sessions === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Finish a workout to see your weekly volume here.
        </Text>
      ) : (
        <>
          <Text variant="supporting" color="textSecondary">
            Weekly volume · {formatWeight(volume, unitSystem, 0)} in total
          </Text>
          <BarChart data={data} tone="progress" testID="volume-chart" />
        </>
      )}
    </Card>
  );
}

/** Working sets per muscle group. Secondary muscles count as half a set. */
export function MuscleBalanceCard({ sets, title }: { sets: Record<MuscleGroup, number>; title: string }) {
  const max = Math.max(...MUSCLE_GROUPS.map((g) => sets[g]), 1);
  const total = MUSCLE_GROUPS.reduce((t, g) => t + sets[g], 0);
  return (
    <Card style={styles.card} testID="muscle-card">
      <CardTitle icon={Medal} title={title} />
      {total === 0 ? (
        <Text variant="supporting" color="textSecondary">
          No strength sets in this period yet.
        </Text>
      ) : (
        MUSCLE_GROUPS.map((g) => (
          <View key={g} style={styles.muscleRow}>
            <Text variant="supporting" style={styles.muscleLabel}>
              {MUSCLE_GROUP_LABELS[g]}
            </Text>
            <ProgressBar ratio={sets[g] / max} tone="progress" height={8} accessibilityLabel={MUSCLE_GROUP_LABELS[g]} valueText={`${formatNumber(sets[g], 1)} sets`} style={styles.flex} />
            <Text variant="supportingStrong" tabular style={styles.muscleValue}>
              {formatNumber(sets[g], sets[g] % 1 === 0 ? 0 : 1)}
            </Text>
          </View>
        ))
      )}
      <Text variant="meta" color="textTertiary">
        Sets per muscle group. Secondary muscles count as half a set.
      </Text>
    </Card>
  );
}

export function RecordsCard({ records, unitSystem, hideWeight }: { records: readonly RecordEvent[]; unitSystem: UnitSystem; hideWeight: boolean }) {
  const today = toDayKey();
  return (
    <Card padded={false} style={styles.listCard} testID="records-card">
      <View style={styles.padded}>
        <CardTitle icon={Trophy} title="Recent records" />
      </View>
      {records.length === 0 ? (
        <View style={styles.padded}>
          <EmptyState icon={Trophy} title="No records yet" message="Beat a previous best and it shows up here." compact tone="motivation" />
        </View>
      ) : (
        records.map((r, i) => (
          <View key={`${r.sessionId}-${r.exerciseId}-${r.kind}`}>
            {i > 0 ? <Divider inset={SPACING.md} /> : null}
            <ListRow
              title={r.exerciseName}
              subtitle={`${RECORD_LABELS[r.kind]} · ${relativeDayLabel(toDayKey(new Date(r.achievedAt)), today)}`}
              value={hideWeight && r.kind !== 'maxReps' && r.kind !== 'maxDurationSeconds' && r.kind !== 'maxDistanceM' ? null : formatRecordValue(r.kind, r.value, unitSystem)}
              icon={Trophy}
              iconTone="motivation"
              onPress={() => router.push(`/exercises/${encodeURIComponent(r.exerciseId)}`)}
            />
          </View>
        ))
      )}
    </Card>
  );
}

export function NutritionAveragesCard({ averages, days, hideCalories, unitSystem }: { averages: NutritionAverages; days: number; hideCalories: boolean; unitSystem: UnitSystem }) {
  return (
    <Card style={styles.card} testID="nutrition-averages">
      <CardTitle icon={Scale} title={`Nutrition, last ${days} days`} />
      {averages.loggedDays === 0 && averages.waterDays === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Log food or water to see your averages.
        </Text>
      ) : (
        <>
          <View style={styles.tiles}>
            {hideCalories ? null : (
              <StatTile label="Calories" value={averages.avgKcal === null ? '–' : formatNumber(averages.avgKcal)} unit="kcal" tone="accent" plain />
            )}
            <StatTile label="Protein" value={averages.avgProteinG === null ? '–' : formatNumber(averages.avgProteinG)} unit="g" tone="progress" plain />
            <StatTile label="Water" value={averages.avgWaterMl === null ? '–' : formatVolume(averages.avgWaterMl, unitSystem)} tone="hydration" plain />
          </View>
          <Text variant="meta" color="textTertiary">
            Daily averages over the {averages.loggedDays} {averages.loggedDays === 1 ? 'day' : 'days'} with food logged
            {averages.waterDays > 0 ? ` and ${averages.waterDays} with water` : ''}. Days without logs are left out.
          </Text>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  listCard: { overflow: 'hidden' },
  padded: { padding: SPACING.md, paddingBottom: SPACING.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flex: { flex: 1 },
  headline: { gap: 2 },
  // Side by side when both labels fit, stacked full width on narrow screens or with large text.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { flexGrow: 1, paddingHorizontal: SPACING.sm },
  tiles: { flexDirection: 'row', gap: SPACING.sm },
  muscleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  muscleLabel: { width: 84 },
  muscleValue: { width: 36, textAlign: 'right' },
});
