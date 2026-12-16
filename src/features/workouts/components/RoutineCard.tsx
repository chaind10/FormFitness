import { Ellipsis, Play } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import type { Routine } from '@/features/workouts/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { weekdayShort, type Weekday } from '@/utils/dates';

export const ROUTINE_ROW_HEIGHT = 104;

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

export interface RoutineCardProps {
  routine: Routine;
  weekStartsOn: Weekday;
  handle?: ReactNode;
  onOpen: () => void;
  onStart?: () => void;
  onMore: () => void;
}

export function RoutineCard({ routine, weekStartsOn, handle, onOpen, onStart, onMore }: RoutineCardProps) {
  const { colors, scheme } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: scheme === 'light' ? StyleSheet.hairlineWidth * 2 : 0 }]}>
      {handle}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${routine.name}. ${routineStats(routine)}. ${scheduleText(routine.scheduledWeekdays, weekStartsOn)}`}
        accessibilityHint="Opens the routine"
        onPress={onOpen}
        pressedScale={1}
        style={styles.main}
        testID={`routine-${routine.id}`}
      >
        <Text variant="cardTitle" numberOfLines={1}>
          {routine.name}
        </Text>
        <Text variant="supporting" color="textSecondary" numberOfLines={1}>
          {routineStats(routine)}
        </Text>
        <Text variant="meta" color="textTertiary" numberOfLines={1}>
          {scheduleText(routine.scheduledWeekdays, weekStartsOn)}
        </Text>
      </PressableScale>
      {onStart ? (
        <Button label="Start" icon={Play} size="compact" onPress={onStart} disabled={routine.exercises.length === 0} accessibilityLabel={`Start ${routine.name}`} style={styles.start} />
      ) : null}
      <IconButton icon={Ellipsis} accessibilityLabel={`More options for ${routine.name}`} onPress={onMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: RADII.card, paddingRight: SPACING.xxs, paddingLeft: SPACING.xxs },
  main: { flex: 1, gap: 2, paddingVertical: SPACING.sm, paddingRight: SPACING.xs, minHeight: 64, justifyContent: 'center' },
  start: { minWidth: 88 },
});
