import { router } from 'expo-router';
import { CircleCheck, Dumbbell, Play, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toneStyle } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { elapsedSeconds } from '@/features/workouts/active/selectors';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { summarizeSession } from '@/features/workouts/logic/performance';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { useNow } from '@/hooks/useNow';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { formatDuration, formatDurationWords } from '@/utils/units';

export interface TodayWorkoutCardProps {
  routine: Routine | null;
  completedToday: readonly WorkoutSession[];
}

/** What to do about training today: continue, start the planned routine, or start something. */
export function TodayWorkoutCard({ routine, completedToday }: TodayWorkoutCardProps) {
  const { colors } = useTheme();
  const { active, startEmpty, startRoutine, resume } = useStartWorkout();
  const now = useNow(1000, active !== null);
  const accent = toneStyle('accent', colors);

  if (active) {
    const done = active.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completedAt).length, 0);
    return (
      <Card style={styles.card} testID="today-workout-active">
        <Header icon={<Play size={20} color={accent.icon} />} iconBg={accent.background} title={active.name} subtitle={`In progress · ${formatDuration(elapsedSeconds(active, now))} · ${done} sets done`} />
        <Button label="Continue workout" onPress={resume} fullWidth testID="continue-workout" />
      </Card>
    );
  }

  const last = completedToday[0];
  if (last && !routine) {
    const summary = summarizeSession(last);
    return (
      <Card style={styles.card} onPress={() => router.push(`/workout/${last.id}`)} accessibilityLabel={`Workout done today: ${last.name}`} testID="today-workout-done">
        <Header
          icon={<CircleCheck size={20} color={accent.icon} />}
          iconBg={accent.background}
          title="Workout done"
          subtitle={`${last.name} · ${formatDurationWords(summary.durationSeconds)} · ${summary.completedSets} sets`}
        />
        <Text variant="supporting" color="textSecondary">
          Nice work. Recovery is part of training too.
        </Text>
      </Card>
    );
  }

  if (routine) {
    const exerciseCount = routine.exercises.length;
    const setCount = routine.exercises.reduce((n, e) => n + Math.max(1, e.targets.length), 0);
    return (
      <Card style={styles.card} testID="today-workout-planned">
        <Header
          icon={<Dumbbell size={20} color={accent.icon} />}
          iconBg={accent.background}
          title={routine.name}
          subtitle={`Planned for today · ${exerciseCount} ${exerciseCount === 1 ? 'exercise' : 'exercises'} · ${setCount} sets`}
        />
        {routine.exercises.length > 0 ? (
          <Text variant="supporting" color="textSecondary" numberOfLines={2}>
            {routine.exercises.map((e) => e.snapshot.name).join(' · ')}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button label="Start" icon={Play} onPress={() => void startRoutine(routine)} style={styles.flex} disabled={routine.exercises.length === 0} testID="start-planned" />
          <Button label="Details" variant="outline" onPress={() => router.push(`/routine/${routine.id}`)} style={styles.flex} />
        </View>
      </Card>
    );
  }

  return (
    <Card style={styles.card} testID="today-workout-none">
      <Header
        icon={<Dumbbell size={20} color={colors.textSecondary} />}
        iconBg={colors.elevated}
        title="No workout planned"
        subtitle="Rest, or train if you feel like it."
      />
      {/* Stacked, so neither label wraps on narrow phones or with larger text. */}
      <View style={styles.stack}>
        <Button label="Start a workout" icon={Plus} variant="secondary" fullWidth onPress={() => void startEmpty()} testID="quick-start" />
        <Button label="Browse routines" variant="ghost" size="compact" onPress={() => router.navigate('/train')} style={styles.center} />
      </View>
    </Card>
  );
}

function Header({ icon, iconBg, title, subtitle }: { icon: React.ReactNode; iconBg: string; title: string; subtitle: string }) {
  return (
    <View style={styles.header}>
      <View style={[styles.icon, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={styles.flex}>
        <Text variant="cardTitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  icon: { width: 44, height: 44, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  stack: { gap: SPACING.xs },
  center: { alignSelf: 'center' },
});
