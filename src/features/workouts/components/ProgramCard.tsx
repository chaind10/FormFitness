import { ArrowRight, Play } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Eyebrow } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import type { ExperienceLevel } from '@/features/profile/types';
import { useStartWorkout } from '@/features/workouts/active/useStartWorkout';
import { LEVEL_LABELS, type CurrentPlan } from '@/features/workouts/programs';
import type { Routine } from '@/features/workouts/types';
import { SPACING } from '@/theme/tokens';
import { relativeDayPhrase, weekdayLong, weekdayOf, type DayKey } from '@/utils/dates';

export interface ProgramCardProps {
  plan: CurrentPlan | null;
  /** The routine scheduled for today that hasn't been done yet. */
  todaysRoutine: Routine | null;
  /** True once a scheduled routine has been done today. */
  doneToday: boolean;
  next: { routine: Routine; day: DayKey } | null;
  today: DayKey;
  experienceLevel: ExperienceLevel | null;
  onChoose: () => void;
}

/** "In 3 days" style phrase for the next workout: "tomorrow", or the weekday name. */
export function whenPhrase(day: DayKey, today: DayKey): string {
  const phrase = relativeDayPhrase(day, today);
  return phrase === 'tomorrow' ? phrase : `on ${weekdayLong(weekdayOf(day))}`;
}

/** The Train screen's "Current program" card, with the one action that matters today. */
export function ProgramCard({ plan, todaysRoutine, doneToday, next, today, experienceLevel, onChoose }: ProgramCardProps) {
  const { active, startRoutine, resume } = useStartWorkout();
  const level = plan?.level ?? experienceLevel;
  const status = !plan
    ? null
    : todaysRoutine
      ? `Today: ${todaysRoutine.name}`
      : next
        ? `${doneToday ? 'Done for today' : 'Rest day today'}. Next: ${next.routine.name} ${whenPhrase(next.day, today)}.`
        : doneToday
          ? 'Done for today.'
          : 'Rest day today.';

  return (
    <View style={styles.root}>
      <Card testID="current-program" style={styles.card}>
        <View style={styles.header}>
          <Eyebrow label="Current program" tone="accent" style={styles.flex} />
          {plan ? <Button label="Change" variant="ghost" size="compact" onPress={onChoose} style={styles.change} testID="change-program" /> : null}
        </View>
        <Text variant="section" weight="bold">
          {plan ? plan.name : 'No program yet'}
        </Text>
        <Text variant="supporting" color="textSecondary">
          {plan
            ? [`${plan.daysPerWeek} ${plan.daysPerWeek === 1 ? 'day' : 'days'} per week`, level ? LEVEL_LABELS[level] : null].filter(Boolean).join(' · ')
            : 'Pick a ready-made weekly plan, or give your own routines training days.'}
        </Text>
        {status ? (
          <Text variant="supportingStrong" color={todaysRoutine ? 'accentText' : 'textSecondary'}>
            {status}
          </Text>
        ) : null}
      </Card>
      {active ? (
        <Button label={`Continue ${active.name}`} icon={Play} fullWidth onPress={resume} testID="continue-workout" />
      ) : !plan ? (
        <Button label="Choose a program" fullWidth onPress={onChoose} testID="choose-program" />
      ) : todaysRoutine ? (
        <Button
          label="Start today's workout"
          trailingIcon={ArrowRight}
          fullWidth
          disabled={todaysRoutine.exercises.length === 0}
          accessibilityHint={todaysRoutine.exercises.length === 0 ? 'Add an exercise to this routine first' : `Starts ${todaysRoutine.name}`}
          onPress={() => void startRoutine(todaysRoutine)}
          testID="start-today"
        />
      ) : next && next.routine.exercises.length > 0 ? (
        <Button label={`Start ${next.routine.name} now`} variant="secondary" fullWidth onPress={() => void startRoutine(next.routine)} testID="start-next" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.sm },
  card: { gap: SPACING.xxs },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 28 },
  flex: { flex: 1 },
  change: { minWidth: 0, minHeight: 32, paddingHorizontal: SPACING.xs, marginRight: -SPACING.xs, marginVertical: -SPACING.xs },
});
