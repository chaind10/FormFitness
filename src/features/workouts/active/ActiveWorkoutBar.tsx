import { router } from 'expo-router';
import { ChevronUp, Dumbbell, Timer } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useActiveWorkout } from '@/features/workouts/active/ActiveWorkoutProvider';
import { elapsedSeconds, restRemainingSeconds } from '@/features/workouts/active/selectors';
import { useNow } from '@/hooks/useNow';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { formatDuration } from '@/utils/units';

/** The persistent, compact indicator shown above the tab bar while a workout is in progress. */
export function ActiveWorkoutBar() {
  const { colors, reduceMotion } = useTheme();
  const session = useActiveWorkout((s) => s.session);
  const rest = useActiveWorkout((s) => s.rest.timer);
  const now = useNow(1000, session !== null);
  if (!session) return null;

  const resting = rest.status === 'running' || rest.status === 'paused';
  const elapsed = formatDuration(elapsedSeconds(session, now));
  const restText = resting ? formatDuration(restRemainingSeconds(rest, now)) : null;
  const label = `Workout in progress: ${session.name}, ${elapsed}${restText ? `. Rest ${restText} left` : ''}`;

  return (
    <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(200)} exiting={reduceMotion ? undefined : FadeOutDown.duration(150)}>
      <PressableScale
        testID="active-workout-bar"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens your workout"
        pressedOverlay
        onPress={() => router.push('/workout/active')}
        style={[styles.bar, { backgroundColor: colors.elevated, borderColor: colors.border }]}
      >
        <View style={[styles.icon, { backgroundColor: colors.accent }]}>
          <Dumbbell size={16} color={colors.onAccent} strokeWidth={2.4} />
        </View>
        <View style={styles.text}>
          <Text variant="supportingStrong" numberOfLines={1}>
            {session.name}
          </Text>
          <Text variant="meta" color="textSecondary" tabular>
            {elapsed}
          </Text>
        </View>
        {restText ? (
          <View style={[styles.rest, { backgroundColor: colors.hydrationMuted }]}>
            <Timer size={14} color={colors.hydrationText} />
            <Text variant="supportingStrong" color="hydrationText" tabular>
              {restText}
            </Text>
          </View>
        ) : null}
        <ChevronUp size={20} color={colors.textSecondary} />
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 52,
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  icon: { width: 32, height: 32, borderRadius: RADII.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  rest: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.xs, paddingVertical: 4, borderRadius: RADII.pill },
});
