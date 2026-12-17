import { Pause, Play, SkipForward, X } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { ProgressBar } from '@/components/ui/controls';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useActiveWorkout, useActiveWorkoutActions } from '@/features/workouts/active/ActiveWorkoutProvider';
import { restRemainingSeconds, upNextIndex } from '@/features/workouts/active/selectors';
import { restProgress } from '@/features/workouts/logic/rest-timer';
import { useNow } from '@/hooks/useNow';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { formatDuration } from '@/utils/units';

/**
 * Countdown docked above the bottom of the workout screen while resting. `compact` is a single
 * row (time, pause and skip) for the focused view, shown when its timer card is scrolled away.
 */
export function RestTimerPanel({ compact = false }: { compact?: boolean }) {
  const { colors, reduceMotion } = useTheme();
  const timer = useActiveWorkout((s) => s.rest.timer);
  const restExerciseId = useActiveWorkout((s) => s.rest.exerciseId);
  const session = useActiveWorkout((s) => s.session);
  const actions = useActiveWorkoutActions();
  const running = timer.status === 'running';
  const now = useNow(250, running);

  if (timer.status === 'idle' || !session) return null;

  const nextIndex = restExerciseId ? upNextIndex(session, restExerciseId) : -1;
  const nextName = nextIndex >= 0 ? session.exercises[nextIndex]?.snapshot.name : null;
  const remaining = restRemainingSeconds(timer, now);
  const finished = timer.status === 'finished';
  const paused = timer.status === 'paused';

  const adjust = (delta: number) => {
    haptics.selection();
    actions.adjustRest(delta);
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(180)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(140)}
      style={[styles.panel, compact ? styles.compact : null, { backgroundColor: colors.elevated, borderColor: finished ? colors.accent : colors.border }]}
      testID={compact ? 'rest-panel-compact' : 'rest-panel'}
    >
      <View style={styles.top}>
        <View
          style={styles.flex}
          accessible
          accessibilityLabel={finished ? `Rest is over.${nextName ? ` Up next: ${nextName}.` : ''}` : `Rest, ${formatDuration(remaining)} left${paused ? ', paused' : ''}.${nextName ? ` Up next: ${nextName}.` : ''}`}
        >
          <Text variant="meta" color={finished ? 'accentText' : 'hydrationText'}>
            {finished ? 'REST OVER' : paused ? 'PAUSED' : 'REST'}
          </Text>
          <Text variant={compact ? 'title' : 'display'} tabular style={styles.time} testID={compact ? 'rest-remaining-compact' : 'rest-remaining'}>
            {formatDuration(remaining)}
          </Text>
          {nextName ? (
            <Text variant="supporting" color="textSecondary" numberOfLines={1}>
              Up next: {nextName}
            </Text>
          ) : null}
        </View>
        {finished ? (
          <IconButton icon={X} accessibilityLabel="Dismiss" variant="tonal" onPress={actions.skipRest} testID={compact ? 'rest-dismiss-compact' : 'rest-dismiss'} />
        ) : (
          <View style={styles.controls}>
            <IconButton
              icon={paused ? Play : Pause}
              accessibilityLabel={paused ? 'Resume rest' : 'Pause rest'}
              variant="tonal"
              onPress={paused ? actions.resumeRest : actions.pauseRest}
              testID={compact ? 'rest-pause-compact' : 'rest-pause'}
            />
            <IconButton icon={SkipForward} accessibilityLabel="Skip rest" variant="filled" onPress={actions.skipRest} testID={compact ? 'rest-skip-compact' : 'rest-skip'} />
          </View>
        )}
      </View>
      {!finished && !compact ? (
        <>
          <ProgressBar ratio={restProgress(timer, now)} tone="hydration" accessibilityLabel="Rest progress" valueText={`${formatDuration(remaining)} left`} height={6} />
          <View style={styles.adjustRow}>
            <AdjustButton label="−15 s" onPress={() => adjust(-15)} accessibilityLabel="Remove 15 seconds" />
            <AdjustButton label="+15 s" onPress={() => adjust(15)} accessibilityLabel="Add 15 seconds" />
            <AdjustButton label="+1 min" onPress={() => adjust(60)} accessibilityLabel="Add 1 minute" />
          </View>
        </>
      ) : null}
    </Animated.View>
  );
}

function AdjustButton({ label, onPress, accessibilityLabel }: { label: string; onPress: () => void; accessibilityLabel: string }) {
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
  panel: { borderRadius: RADII.card, borderWidth: 1.5, padding: SPACING.md, gap: SPACING.sm },
  compact: { paddingVertical: SPACING.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  time: { marginVertical: -2 },
  controls: { flexDirection: 'row', gap: SPACING.xs },
  adjustRow: { flexDirection: 'row', gap: SPACING.xs },
  adjust: { flex: 1, minHeight: SIZES.touch, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
});
