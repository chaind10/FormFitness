import { Ellipsis } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import type { Routine } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { weekdayShort, type Weekday } from '@/utils/dates';

export const ROUTINE_ROW_HEIGHT = 72;

export function scheduleText(days: readonly Weekday[], weekStartsOn: Weekday): string {
  if (days.length === 0) return 'Not scheduled';
  if (days.length === 7) return 'Every day';
  const ordered = [...days].sort((a, b) => ((a - weekStartsOn + 7) % 7) - ((b - weekStartsOn + 7) % 7));
  return ordered.map((d) => weekdayShort(d)).join(', ');
}

export function routineStats(routine: Routine): string {
  const exercises = routine.exercises.length;
  const sets = routine.exercises.reduce((n, e) => n + Math.max(1, e.targets.length), 0);
  return `${exercises} ${exercises === 1 ? 'exercise' : 'exercises'} · ${sets} sets`;
}

export function exerciseCount(routine: Routine): string {
  const n = routine.exercises.length;
  return `${n} ${n === 1 ? 'exercise' : 'exercises'}`;
}

export interface RoutineCardProps {
  routine: Routine;
  weekStartsOn: Weekday;
  handle?: ReactNode;
  onOpen: () => void;
  onMore: () => void;
}

/** A routine in "My routines": name and schedule, the number of exercises, and a menu. */
export function RoutineCard({ routine, weekStartsOn, handle, onOpen, onMore }: RoutineCardProps) {
  const { colors, scheme } = useTheme();
  const schedule = scheduleText(routine.scheduledWeekdays, weekStartsOn);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: scheme === 'light' ? StyleSheet.hairlineWidth * 2 : 0 }]}>
      {handle}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${routine.name}. ${routineStats(routine)}. ${schedule}`}
        accessibilityHint="Opens the routine"
        onPress={onOpen}
        pressedScale={1}
        style={styles.main}
        testID={`routine-${routine.id}`}
      >
        <View style={styles.text}>
          <Text variant="bodyStrong" numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {routine.name}
          </Text>
          <Text variant="meta" color={routine.scheduledWeekdays.length > 0 ? 'accentText' : 'textTertiary'} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {schedule}
          </Text>
        </View>
        <Text variant="supporting" color="textSecondary" numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {exerciseCount(routine)}
        </Text>
      </PressableScale>
      <IconButton icon={Ellipsis} accessibilityLabel={`More options for ${routine.name}`} onPress={onMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: RADII.card, paddingRight: SPACING.xxs, paddingLeft: SPACING.xxs },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xs, paddingLeft: SPACING.sm, paddingRight: SPACING.xxs, minHeight: 56 },
  text: { flex: 1, gap: 2 },
});
