import { StyleSheet, View } from 'react-native';

import { ProgressRing } from '@/components/charts/ProgressRing';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useActiveWorkout, useActiveWorkoutActions } from '@/features/workouts/active/ActiveWorkoutProvider';
import { restRemainingSeconds, restSecondsFor } from '@/features/workouts/active/selectors';
import type { SessionExercise } from '@/features/workouts/types';
import { useNow } from '@/hooks/useNow';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { formatDuration } from '@/utils/units';

export interface RestTimerCardProps {
  /** The focused exercise: its rest time is what Start counts down. */
  exercise: SessionExercise | null;
  defaultRestSeconds: number;
  /** Shown while resting: what comes after the rest. */
  nextName: string | null;
}

const RING_SIZE = 104;

/**
 * The focused view's rest timer, as in the designs: Start on the left, the time in a ring, End on
 * the right. The ring empties as the rest runs down. Time can be nudged while it runs.
 */
export function RestTimerCard({ exercise, defaultRestSeconds, nextName }: RestTimerCardProps) {
  const { colors } = useTheme();
  const timer = useActiveWorkout((s) => s.rest.timer);
  const actions = useActiveWorkoutActions();
  const running = timer.status === 'running';
  const now = useNow(250, running);

  const planned = exercise ? restSecondsFor(exercise, defaultRestSeconds) : restSecondsFor({ restSeconds: null }, defaultRestSeconds);
  const idle = timer.status === 'idle';
  const paused = timer.status === 'paused';
  const finished = timer.status === 'finished';
  const total = idle ? planned : Math.round(timer.durationMs / 1000);
  const remaining = idle ? planned : restRemainingSeconds(timer, now);
  const caption = finished ? 'DONE' : paused ? 'PAUSED' : 'REST';
  const spoken = idle
    ? planned > 0
      ? `Rest timer, ${formatDuration(planned)}. Not started.`
      : 'Rest timer is off for this exercise.'
    : finished
      ? `Rest is over.${nextName ? ` Up next: ${nextName}.` : ''}`
      : `Rest, ${formatDuration(remaining)} left${paused ? ', paused' : ''}.${nextName ? ` Up next: ${nextName}.` : ''}`;

  const start = () => {
    haptics.selection();
    actions.startRest(planned, exercise?.id ?? null, nextName);
  };
  const adjust = (delta: number) => {
    haptics.selection();
    actions.adjustRest(delta);
  };

  const primary =
    running ? (
      <Button label="Pause" variant="tonal" onPress={actions.pauseRest} style={styles.side} testID="rest-pause" />
    ) : paused ? (
      <Button label="Resume" variant="tonal" onPress={actions.resumeRest} style={styles.side} testID="rest-pause" />
    ) : (
      <Button
        label="Start"
        variant="tonal"
        disabled={planned === 0 || !exercise}
        accessibilityLabel={planned > 0 ? `Start a ${formatDuration(planned)} rest` : 'Start rest'}
        accessibilityHint={planned === 0 ? 'Set a rest time in the exercise options first' : undefined}
        onPress={start}
        style={styles.side}
        testID="rest-start"
      />
    );

  return (
    <View style={styles.root}>
      <View style={[styles.card, { backgroundColor: colors.surface }]} testID="rest-card">
        {primary}
        <ProgressRing
          value={remaining}
          target={total > 0 ? total : null}
          tone="accent"
          size={RING_SIZE}
          strokeWidth={8}
          accessibilityLabel="Rest timer"
          valueText={spoken}
          testID="rest-ring"
        >
          <Text variant="metric" tabular style={styles.time} testID="rest-remaining" maxFontSizeMultiplier={1.2}>
            {idle && planned === 0 ? 'Off' : formatDuration(remaining)}
          </Text>
          <Text variant="meta" weight="bold" color={finished ? 'accentText' : 'textSecondary'} style={styles.caption} maxFontSizeMultiplier={1.2}>
            {caption}
          </Text>
        </ProgressRing>
        <Button
          label="End"
          variant="secondary"
          disabled={idle}
          accessibilityLabel="End rest"
          onPress={actions.skipRest}
          style={styles.side}
          testID="rest-skip"
        />
      </View>
      {running || paused ? (
        <View style={styles.adjustRow}>
          <Adjust label="−15 s" accessibilityLabel="Remove 15 seconds" onPress={() => adjust(-15)} />
          <Adjust label="+15 s" accessibilityLabel="Add 15 seconds" onPress={() => adjust(15)} />
          <Adjust label="+1 min" accessibilityLabel="Add 1 minute" onPress={() => adjust(60)} />
        </View>
      ) : null}
    </View>
  );
}

function Adjust({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={[styles.adjust, { backgroundColor: colors.surface }]}>
      <Text variant="supportingStrong" tabular>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.xs },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    borderRadius: RADII.card,
    padding: SPACING.md,
  },
  side: { flex: 1, minWidth: 0, alignSelf: 'center' },
  time: { fontSize: 22, lineHeight: 26 },
  caption: { letterSpacing: 0.8, fontSize: 10, lineHeight: 12 },
  adjustRow: { flexDirection: 'row', gap: SPACING.xs },
  adjust: { flex: 1, minHeight: SIZES.touch, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
});
