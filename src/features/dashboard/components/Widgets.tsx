import { router } from 'expo-router';
import { Bell, ChartColumn, Trophy, Utensils } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { toneStyle, type Tone } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { summarizeDay } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import type { DashboardWidget, Profile } from '@/features/profile/types';
import { sessionDayKey } from '@/features/progress/logic/progress';
import { formatRecordValue, formatVolumeKg } from '@/features/workouts/format';
import { RECORD_LABELS, summarizeSession } from '@/features/workouts/logic/performance';
import { recordHistory } from '@/features/workouts/logic/records';
import type { WorkoutSession } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { addDays, diffInDays, relativeDayLabel, startOfWeek, type DayKey, type Weekday } from '@/utils/dates';
import { formatNumber } from '@/utils/units';

/** Widgets that work today. Health-based widgets need Apple Health / Health Connect (planned). */
export const AVAILABLE_WIDGETS: readonly DashboardWidget[] = ['personal_records', 'weekly_goal', 'meal_plan', 'reminders'];

export const WIDGET_INFO: Record<DashboardWidget, { title: string; description: string; available: boolean }> = {
  personal_records: { title: 'Recent records', description: 'Your latest personal bests.', available: true },
  weekly_goal: { title: 'Week in numbers', description: 'Workouts, sets and volume compared with last week.', available: true },
  meal_plan: { title: "Today's meals", description: 'Calories and protein for each meal.', available: true },
  reminders: { title: 'Reminders', description: 'The reminders you have turned on.', available: true },
  steps: { title: 'Steps', description: 'Needs Apple Health or Health Connect (coming soon).', available: false },
  sleep: { title: 'Sleep', description: 'Needs Apple Health or Health Connect (coming soon).', available: false },
  recovery: { title: 'Recovery', description: 'Needs Apple Health or Health Connect (coming soon).', available: false },
  mood: { title: 'Mood check-in', description: 'Coming soon.', available: false },
};

export interface WidgetData {
  today: DayKey;
  profile: Profile;
  sessions: readonly WorkoutSession[];
  diary: readonly DiaryEntry[];
}

export function DashboardWidgets({ data }: { data: WidgetData }) {
  const enabled = data.profile.dashboardWidgets.filter((w) => w.enabled && WIDGET_INFO[w.key].available);
  if (enabled.length === 0) return null;
  return (
    <View style={styles.list}>
      {enabled.map((w) => {
        switch (w.key) {
          case 'personal_records':
            return <RecordsWidget key={w.key} data={data} />;
          case 'weekly_goal':
            return <WeekNumbersWidget key={w.key} data={data} />;
          case 'meal_plan':
            return <MealsWidget key={w.key} data={data} />;
          case 'reminders':
            return <RemindersWidget key={w.key} profile={data.profile} />;
          default:
            return null;
        }
      })}
    </View>
  );
}

function WidgetCard({ icon: Icon, tone, title, onPress, children, testID }: { icon: typeof Trophy; tone: Tone; title: string; onPress?: () => void; children: React.ReactNode; testID: string }) {
  const { colors } = useTheme();
  const t = toneStyle(tone, colors);
  return (
    <Card style={styles.card} onPress={onPress} accessibilityLabel={onPress ? title : undefined} testID={testID}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: t.background }]}>
          <Icon size={18} color={t.icon} />
        </View>
        <Text variant="cardTitle" style={styles.flex}>
          {title}
        </Text>
      </View>
      {children}
    </Card>
  );
}

function RecordsWidget({ data }: { data: WidgetData }) {
  const records = useMemo(() => recordHistory(data.sessions).slice(0, 3), [data.sessions]);
  return (
    <WidgetCard icon={Trophy} tone="motivation" title="Recent records" testID="widget-records" onPress={() => router.navigate('/progress')}>
      {records.length === 0 ? (
        <Text variant="supporting" color="textSecondary">
          Records appear once you repeat an exercise and beat a previous best.
        </Text>
      ) : (
        records.map((r) => (
          <View key={`${r.sessionId}-${r.exerciseId}-${r.kind}`} style={styles.line}>
            <View style={styles.flex}>
              <Text variant="supportingStrong" numberOfLines={1}>
                {r.exerciseName}
              </Text>
              <Text variant="meta" color="textSecondary">
                {`${RECORD_LABELS[r.kind]} · ${relativeDayLabel(sessionDayKey({ startedAt: r.achievedAt }), data.today)}`}
              </Text>
            </View>
            <Text variant="supportingStrong" tabular>
              {formatRecordValue(r.kind, r.value, data.profile.unitSystem)}
            </Text>
          </View>
        ))
      )}
    </WidgetCard>
  );
}

function WeekNumbersWidget({ data }: { data: WidgetData }) {
  const stats = useMemo(() => {
    const weekStart = startOfWeek(data.today, data.profile.weekStartsOn as Weekday);
    const lastWeekStart = addDays(weekStart, -7);
    const sum = (from: DayKey, to: DayKey) => {
      let sessions = 0;
      let sets = 0;
      let volume = 0;
      for (const s of data.sessions) {
        const day = sessionDayKey(s);
        if (day < from || day > to) continue;
        const summary = summarizeSession(s);
        sessions += 1;
        sets += summary.workingSets;
        volume += summary.volumeKg;
      }
      return { sessions, sets, volume };
    };
    // Compare like with like: this week so far against the same days last week.
    const elapsed = diffInDays(weekStart, data.today);
    return { current: sum(weekStart, data.today), previous: sum(lastWeekStart, addDays(lastWeekStart, elapsed)) };
  }, [data.sessions, data.today, data.profile.weekStartsOn]);
  const system = data.profile.unitSystem;
  const items = [
    { label: 'Workouts', now: String(stats.current.sessions), before: stats.previous.sessions },
    { label: 'Working sets', now: formatNumber(stats.current.sets), before: stats.previous.sets },
    { label: 'Volume', now: formatVolumeKg(stats.current.volume, system), before: null as number | null },
  ];
  return (
    <WidgetCard icon={ChartColumn} tone="progress" title="Week in numbers" testID="widget-week" onPress={() => router.navigate('/progress')}>
      <View style={styles.stats}>
        {items.map((i) => (
          <View key={i.label} style={styles.stat}>
            <Text variant="metric" tabular numberOfLines={1} adjustsFontSizeToFit>
              {i.now}
            </Text>
            <Text variant="meta" color="textSecondary">
              {i.label}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="meta" color="textTertiary">
        {`Same point last week: ${stats.previous.sessions} ${stats.previous.sessions === 1 ? 'workout' : 'workouts'}, ${stats.previous.sets} sets.`}
      </Text>
    </WidgetCard>
  );
}

function MealsWidget({ data }: { data: WidgetData }) {
  const slots = data.profile.mealSlots;
  const summary = useMemo(() => summarizeDay(data.diary, slots.map((s) => s.key)), [data.diary, slots]);
  const hideCalories = data.profile.privacy.hideCalories;
  return (
    <WidgetCard icon={Utensils} tone="accent" title="Today's meals" testID="widget-meals" onPress={() => router.navigate('/nutrition')}>
      {slots.map((slot) => {
        const t = summary.byMeal[slot.key];
        const count = t?.count ?? 0;
        const kcal = t?.totals.energy_kcal ?? 0;
        const protein = t?.totals.protein_g ?? 0;
        return (
          <View key={slot.key} style={styles.line}>
            <Text variant="supportingStrong" style={styles.flex} numberOfLines={1}>
              {slot.name}
            </Text>
            <Text variant="supporting" color="textSecondary" tabular>
              {count === 0 ? 'Not logged' : hideCalories ? `${formatNumber(protein)} g protein` : `${formatNumber(kcal)} kcal · ${formatNumber(protein)} g protein`}
            </Text>
          </View>
        );
      })}
    </WidgetCard>
  );
}

function RemindersWidget({ profile }: { profile: Profile }) {
  const n = profile.notifications;
  const on = [
    n.workoutReminders ? 'Workouts' : null,
    n.hydrationReminders ? 'Water' : null,
    n.mealReminders ? 'Meals' : null,
    n.weeklySummary ? 'Weekly summary' : null,
  ].filter((x): x is string => x !== null);
  return (
    <WidgetCard icon={Bell} tone="hydration" title="Reminders" testID="widget-reminders" onPress={() => router.push('/profile/notifications')}>
      <Text variant="supporting" color="textSecondary">
        {on.length === 0 ? 'No reminders are on. Tap to choose some.' : `On: ${on.join(', ')}.`}
      </Text>
    </WidgetCard>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.md },
  card: { gap: SPACING.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  icon: { width: 32, height: 32, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 36 },
  stats: { flexDirection: 'row', gap: SPACING.sm },
  stat: { flex: 1, gap: 2 },
});
