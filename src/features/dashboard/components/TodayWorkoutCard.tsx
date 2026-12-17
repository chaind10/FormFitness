import { router } from 'expo-router';
import { ArrowRight, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Eyebrow } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { elapsedSeconds } from '@/features/workouts/active/selectors';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { whenPhrase } from '@/features/workouts/components/ProgramCard';
import { exerciseCount } from '@/features/workouts/components/RoutineCard';
import { summarizeSession } from '@/features/workouts/logic/performance';
import { routineFocus } from '@/features/workouts/programs';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { useNow } from '@/hooks/useNow';
import { FONTS, SPACING } from '@/theme/tokens';
import type { DayKey } from '@/utils/dates';
import { formatDuration, formatDurationWords } from '@/utils/units';

export interface TodayWorkoutCardProps {
  /** The routine scheduled for today that hasn't been done yet. */
  routine: Routine | null;
  completedToday: readonly WorkoutSession[];
  /** The next scheduled routine after today, if there's a schedule. */
  next: { routine: Routine; day: DayKey } | null;
  today: DayKey;
}

/** One line about a routine: "6 exercises · Strength & hypertrophy". */
export function routineSummary(routine: Routine): string {
  const focus = routineFocus(routine);
  const sets = routine.exercises.reduce((n, e) => n + Math.max(1, e.targets.length), 0);
  return `${exerciseCount(routine)} · ${focus ?? `${sets} sets`}`;
}

/** "Today's training": continue, start the planned routine, or start something. */
export function TodayWorkoutCard({ routine, completedToday, next, today }: TodayWorkoutCardProps) {
  const { active, startEmpty, startRoutine, resume } = useStartWorkout();
  const now = useNow(1000, active !== null);

  if (active) {
    const done = active.exercises.reduce((n, e) => n + e.sets.filter((s) => s.completedAt).length, 0);
    return (
      <Card tone="accent" style={styles.card} testID="today-workout-active">
        <Eyebrow label="Workout in progress" tone="accent" />
        <Text variant="section" style={styles.title} numberOfLines={2}>
          {active.name}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {`${formatDuration(elapsedSeconds(active, now))} · ${done} ${done === 1 ? 'set' : 'sets'} done`}
        </Text>
        <Button label="Continue workout" trailingIcon={ArrowRight} onPress={resume} fullWidth style={styles.action} testID="continue-workout" />
      </Card>
    );
  }

  if (routine) {
    return (
      <Card tone="accent" style={styles.card} testID="today-workout-planned">
        <Eyebrow label="Today's training" tone="accent" />
        <Text variant="section" style={styles.title} numberOfLines={2}>
          {routine.name}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {routineSummary(routine)}
        </Text>
        <Button
          label="Start workout"
          trailingIcon={ArrowRight}
          onPress={() => void startRoutine(routine)}
          fullWidth
          disabled={routine.exercises.length === 0}
          accessibilityLabel={`Start ${routine.name}`}
          accessibilityHint={routine.exercises.length === 0 ? 'Add an exercise to this routine first' : undefined}
          style={styles.action}
          testID="start-planned"
        />
      </Card>
    );
  }

  const last = completedToday[0];
  if (last) {
    const summary = summarizeSession(last);
    return (
      <Card style={styles.card} testID="today-workout-done">
        <Eyebrow label="Today's training" tone="accent" />
        <Text variant="section" style={styles.title}>
          Workout done
        </Text>
        <Text variant="supporting" color="textSecondary">
          {`${last.name} · ${formatDurationWords(summary.durationSeconds)} · ${summary.completedSets} ${summary.completedSets === 1 ? 'set' : 'sets'}`}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {next ? `Nice work. Next up: ${next.routine.name} ${whenPhrase(next.day, today)}.` : 'Nice work. Recovery is part of training too.'}
        </Text>
        <Button label="View workout" variant="secondary" onPress={() => router.push(`/workout/${last.id}`)} fullWidth style={styles.action} testID="view-today-workout" />
      </Card>
    );
  }

  return (
    <Card style={styles.card} testID="today-workout-none">
      <Eyebrow label="Today's training" tone="accent" />
      <Text variant="section" style={styles.title}>
        {next ? 'Rest day' : 'No workout planned'}
      </Text>
      <Text variant="supporting" color="textSecondary">
        {next
          ? `Next up: ${next.routine.name} ${whenPhrase(next.day, today)}. Recovery is part of training too.`
          : 'Choose a program on Train, or start a workout whenever you like.'}
      </Text>
      {/* Stacked, so neither label wraps on narrow phones or with larger text. */}
      <View style={styles.stack}>
        <Button label="Start a workout" icon={Plus} variant="secondary" fullWidth onPress={() => void startEmpty()} testID="quick-start" />
        {next ? null : <Button label="Choose a program" variant="ghost" size="compact" onPress={() => router.navigate('/train')} style={styles.center} testID="today-choose-program" />}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xxs },
  title: { fontSize: 24, lineHeight: 30, fontFamily: FONTS.bold },
  action: { marginTop: SPACING.md },
  stack: { gap: SPACING.xs, marginTop: SPACING.md },
  center: { alignSelf: 'center' },
});
