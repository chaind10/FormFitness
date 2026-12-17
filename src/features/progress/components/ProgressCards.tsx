import { router } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, Dumbbell, EyeOff, Medal, Plus, Ruler, Scale, Trophy } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarChart, type BarDatum } from '@/components/charts/BarChart';
import { LineChart, type LinePoint } from '@/components/charts/LineChart';
import { ProgressRing } from '@/components/charts/ProgressRing';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/controls';
import { EmptyState, Eyebrow, StatTile } from '@/components/ui/display';
import { Text, type TextColor } from '@/components/ui/Text';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUPS, type MuscleGroup } from '@/features/exercises/types';
import {
  formatLoad,
  formatPercentChange,
  spokenLoad,
  type Consistency,
  type NutritionAverages,
  type StreakWeek,
  type VolumeComparison,
} from '@/features/progress/logic/overview';
import type { WeeklyVolumePoint } from '@/features/progress/logic/progress';
import { formatRecordValue } from '@/features/workouts/format';
import { RECORD_LABELS } from '@/features/workouts/logic/performance';
import type { RecordEvent } from '@/features/workouts/logic/records';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { formatDayShort, relativeDayLabel, toDayKey } from '@/utils/dates';
import { formatFixed, formatNumber, formatVolume, formatWeight, weightFromKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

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

function HiddenMark({ label = 'Weight numbers are hidden in your privacy settings' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={label}>
      <EyeOff size={18} color={colors.textSecondary} />
    </View>
  );
}

/** The smoothed body-weight trend: latest value, change over the range, and the line. */
export function WeightTrendCard({
  points,
  latestTrendKg,
  changeText,
  unitSystem,
  hideWeight,
  isMinor,
  onLog,
}: {
  points: readonly LinePoint[];
  latestTrendKg: number | null;
  changeText: string | null;
  unitSystem: UnitSystem;
  hideWeight: boolean;
  isMinor: boolean;
  onLog: () => void;
}) {
  const unit = weightUnitLabel(unitSystem);
  const showChange = Boolean(changeText) && !hideWeight && !isMinor;
  return (
    <Card tone="accent" style={styles.card} testID="weight-card">
      <View style={styles.eyebrowRow}>
        <Eyebrow label="Body weight" tone="accent" style={styles.flex} />
        {hideWeight ? <HiddenMark /> : null}
      </View>
      {points.length === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Log your weight to see a trend. Day-to-day changes are mostly water; the trend smooths them out.
        </Text>
      ) : (
        <>
          <View style={styles.headlineRow}>
            {!hideWeight && latestTrendKg !== null ? (
              <Text
                variant="title"
                tabular
                accessibilityLabel={`Trend weight ${formatFixed(weightFromKg(latestTrendKg, unitSystem), 1)} ${unitSystem === 'imperial' ? 'pounds' : 'kilograms'}`}
                testID="weight-value"
              >
                {`${formatFixed(weightFromKg(latestTrendKg, unitSystem), 1)} ${unit}`}
              </Text>
            ) : (
              <Text variant="supporting" color="textSecondary">
                {hideWeight ? 'Numbers hidden' : ''}
              </Text>
            )}
            {showChange ? (
              <Text variant="supportingStrong" color="accentText" style={styles.change} testID="weight-change">
                {changeText}
              </Text>
            ) : null}
          </View>
          {points.length >= 2 ? (
            <LineChart
              points={points}
              formatY={(v) => `${formatNumber(v, 1)} ${unit}`}
              tone="accent"
              variant="area"
              height={140}
              hideValues={hideWeight}
              accessibilityLabel={hideWeight ? 'Weight trend chart. Numbers are hidden.' : `Weight trend chart with ${points.length} weigh-ins. Press and drag to read a day.`}
              testID="weight-chart"
            />
          ) : (
            <Text variant="supporting" color="textSecondary">
              One more weigh-in and the trend appears.
            </Text>
          )}
          {isMinor ? (
            <Text variant="meta" color="textSecondary">
              While you are still growing, weight going up is normal and healthy. Focus on strength, energy and sleep.
            </Text>
          ) : null}
        </>
      )}
      <View style={styles.actions}>
        <Button label="Log weight" icon={Plus} variant="tonal" tone="accent" size="compact" onPress={onLog} style={styles.action} testID="log-weight" />
        <Button
          label="Measurements"
          icon={Ruler}
          variant="ghost"
          size="compact"
          onPress={() => router.push('/progress/measurements')}
          style={styles.action}
          testID="open-measurements"
        />
      </View>
    </Card>
  );
}

/** Workouts done against the plan, as a ring. */
export function ConsistencyCard({ consistency }: { consistency: Consistency }) {
  const { completed, planned, percent, fromSchedule } = consistency;
  return (
    <Card tone="hydration" style={styles.tile} testID="consistency-card">
      <Eyebrow label="Consistency" tone="hydration" />
      <ProgressRing
        value={completed}
        target={planned}
        tone="hydration"
        size={104}
        strokeWidth={9}
        accessibilityLabel="Consistency"
        valueText={`${formatNumber(completed)} of ${formatNumber(planned)} ${fromSchedule ? 'scheduled workouts so far' : 'workouts in your weekly target'}, ${percent}%`}
        style={styles.ring}
        testID="consistency-ring"
      >
        <Text variant="metric" tabular maxFontSizeMultiplier={1.2}>{`${percent}%`}</Text>
        <Text variant="meta" color="textSecondary" tabular maxFontSizeMultiplier={1.2}>
          {`${formatNumber(completed)} / ${formatNumber(planned)}`}
        </Text>
      </ProgressRing>
      <Text variant="supporting" color="textSecondary" align="center">
        Workouts completed
      </Text>
    </Card>
  );
}

/** Weeks in a row that met the weekly workout target, with the last few weeks as bars. */
export function StreakCard({ streakWeeks, weeks, target }: { streakWeeks: number; weeks: readonly StreakWeek[]; target: number }) {
  const { colors } = useTheme();
  const met = weeks.filter((w) => w.met).length;
  return (
    <Card tone="motivation" style={styles.tile} testID="streak-card">
      <Eyebrow label="Current streak" tone="motivation" />
      <View style={styles.streakBody}>
        <Text variant="title" color="motivationText" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} testID="streak-value">
          {`${formatNumber(streakWeeks)} ${streakWeeks === 1 ? 'week' : 'weeks'}`}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {streakWeeks > 0 ? 'Keep showing up.' : `Reach ${target} ${target === 1 ? 'workout' : 'workouts'} in a week to start one.`}
        </Text>
      </View>
      <View
        style={styles.bars}
        accessible
        accessibilityLabel={`Last ${weeks.length} weeks: ${met} met your target of ${target} ${target === 1 ? 'workout' : 'workouts'}.`}
        testID="streak-weeks"
      >
        {weeks.map((w) => (
          <View
            key={w.weekStart}
            style={[
              styles.bar,
              w.met
                ? { backgroundColor: colors.motivation }
                : w.current
                  ? { borderColor: colors.motivation, borderWidth: 1.5 }
                  : { backgroundColor: colors.motivationMuted },
            ]}
          />
        ))}
      </View>
    </Card>
  );
}

/** Total load lifted in the range, and how it compares with the period before. */
export function VolumeCard({ comparison, unitSystem, period }: { comparison: VolumeComparison; unitSystem: UnitSystem; period: string }) {
  const { colors } = useTheme();
  const change = comparison.changePercent;
  const Arrow = change !== null && change < 0 ? ArrowDownRight : ArrowUpRight;
  const changeText = change === null ? null : formatPercentChange(change);
  const spokenChange =
    change === null ? '' : changeText === '0%' ? ', the same as the period before' : `, ${change > 0 ? 'up' : 'down'} ${formatNumber(Math.abs(change), 1)}% on the period before`;
  return (
    <Card
      tone="progress"
      style={styles.card}
      accessibilityLabel={`Training volume ${period}: ${spokenLoad(comparison.volumeKg, unitSystem)}${spokenChange}.`}
      testID="volume-card"
    >
      <Eyebrow label="Training volume" tone="progress" />
      <View style={styles.headlineRow}>
        <Text variant="metric" tabular testID="volume-value">
          {formatLoad(comparison.volumeKg, unitSystem)}
        </Text>
        {changeText ? (
          <View style={styles.changeRow} testID="volume-change">
            <Text variant="bodyStrong" color="progressText" tabular>
              {changeText}
            </Text>
            {changeText === '0%' ? null : <Arrow size={18} color={colors.progressText} strokeWidth={2.4} />}
          </View>
        ) : (
          <Text variant="meta" color="textSecondary" style={styles.change}>
            {`${formatNumber(comparison.sessions)} ${comparison.sessions === 1 ? 'workout' : 'workouts'} ${period}`}
          </Text>
        )}
      </View>
    </Card>
  );
}

const RECORD_COLORS: readonly TextColor[] = ['accentText', 'motivationText', 'progressText'];
const BODY_KINDS = new Set(['maxReps', 'maxDurationSeconds', 'maxDistanceM']);

/** Records set in the range, one row per exercise. */
export function RecordsList({ rows, unitSystem, hideWeight }: { rows: readonly RecordEvent[]; unitSystem: UnitSystem; hideWeight: boolean }) {
  const today = toDayKey();
  if (rows.length === 0) {
    return (
      <Card testID="records-card">
        <EmptyState icon={Trophy} title="No records in this period" message="Beat a previous best and it shows up here." compact tone="motivation" />
      </Card>
    );
  }
  return (
    <View style={styles.records} testID="records-card">
      {rows.map((r, i) => {
        const hidden = hideWeight && !BODY_KINDS.has(r.kind);
        const value = formatRecordValue(r.kind, r.value, unitSystem);
        const when = relativeDayLabel(toDayKey(new Date(r.achievedAt)), today);
        return (
          <Card
            key={`${r.exerciseId}-${r.kind}`}
            padded={false}
            style={styles.recordRow}
            onPress={() => router.push(`/exercises/${encodeURIComponent(r.exerciseId)}`)}
            accessibilityLabel={`${r.exerciseName}. ${RECORD_LABELS[r.kind]}${hidden ? '' : `, ${value}`}. ${when}.`}
            accessibilityHint="Opens the exercise"
            testID={`record-${r.exerciseId}`}
          >
            <View style={styles.flex}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {r.exerciseName}
              </Text>
              <Text variant="meta" color="textSecondary" numberOfLines={1}>
                {`${RECORD_LABELS[r.kind]} · ${when}`}
              </Text>
            </View>
            {hidden ? (
              <HiddenMark />
            ) : (
              <Text variant="bodyStrong" color={RECORD_COLORS[i % RECORD_COLORS.length]} tabular>
                {value}
              </Text>
            )}
          </Card>
        );
      })}
    </View>
  );
}

/** Totals for the range, with a bar for each calendar week's volume. */
export function TrainingCard({
  weeks,
  totals,
  unitSystem,
  showChart,
}: {
  weeks: readonly WeeklyVolumePoint[];
  totals: VolumeComparison;
  unitSystem: UnitSystem;
  showChart: boolean;
}) {
  const today = toDayKey();
  const data: BarDatum[] = weeks.map((w) => ({
    key: w.weekStart,
    label: formatDayShort(w.weekStart),
    value: Math.round(weightFromKg(w.volumeKg, unitSystem)),
    valueText: `${formatWeight(w.volumeKg, unitSystem, 0)} · ${w.sessions} ${w.sessions === 1 ? 'workout' : 'workouts'}`,
    accessibilityLabel: `Week of ${relativeDayLabel(w.weekStart, today)}: ${formatWeight(w.volumeKg, unitSystem, 0)} lifted in ${w.sessions} ${w.sessions === 1 ? 'workout' : 'workouts'}`,
  }));
  const weeklyWorkouts = weeks.reduce((t, w) => t + w.sessions, 0);
  return (
    <Card style={styles.card} testID="training-card">
      <CardTitle icon={Dumbbell} title="Workouts and volume" />
      <View style={styles.tiles}>
        <StatTile label="Workouts" value={formatNumber(totals.sessions)} plain />
        <StatTile label="Working sets" value={formatNumber(totals.workingSets)} plain />
        <StatTile label="Volume" value={formatLoad(totals.volumeKg, unitSystem)} plain />
      </View>
      {weeklyWorkouts === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Finish a workout to see your weekly volume here.
        </Text>
      ) : showChart ? (
        <>
          <Text variant="meta" color="textSecondary">
            Volume by calendar week
          </Text>
          <BarChart data={data} tone="progress" testID="volume-chart" />
        </>
      ) : null}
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
  tile: { flex: 1, gap: SPACING.sm, minWidth: 150 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flex: { flex: 1 },
  headlineRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: SPACING.sm, rowGap: 2 },
  change: { flexShrink: 1, textAlign: 'right' },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
  ring: { alignSelf: 'center' },
  streakBody: { flex: 1, gap: SPACING.xxs, justifyContent: 'center' },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 16, borderRadius: 5 },
  records: { gap: SPACING.xs },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 56, borderRadius: RADII.md },
  // Side by side when both labels fit, stacked full width on narrow screens or with large text.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { flexGrow: 1, paddingHorizontal: SPACING.sm },
  tiles: { flexDirection: 'row', gap: SPACING.sm },
  muscleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  muscleLabel: { width: 84 },
  muscleValue: { width: 36, textAlign: 'right' },
});
