import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import type { ConsistencyDay } from '@/features/progress/logic/progress';
import { useTheme } from '@/theme/ThemeProvider';
import { SIZES, SPACING } from '@/theme/tokens';
import { dayKeyToDate, formatDayLong, weekdayInitial } from '@/utils/dates';

export interface WeekCalendarProps {
  days: readonly ConsistencyDay[];
  onPressDay?: (day: ConsistencyDay) => void;
  testID?: string;
}

function describe(day: ConsistencyDay): string {
  const date = formatDayLong(day.dayKey);
  const status = day.completed ? 'workout completed' : day.planned ? (day.isFuture || day.isToday ? 'workout planned' : 'planned') : 'rest day';
  return `${day.isToday ? 'Today, ' : ''}${date}, ${status}`;
}

/**
 * Seven-day consistency strip. Completed days are filled, planned days are outlined and rest days
 * are quiet. A missed plan is never shown as a failure.
 */
export function WeekCalendar({ days, onPressDay, testID }: WeekCalendarProps) {
  const { colors, scheme } = useTheme();
  const doneFill = scheme === 'dark' ? colors.accent : colors.accentText;
  const doneIcon = scheme === 'dark' ? colors.onAccent : '#FFFFFF';

  return (
    <View style={styles.row} testID={testID} accessibilityRole="list">
      {days.map((day) => {
        const dateNumber = dayKeyToDate(day.dayKey).getDate();
        const circle = (
          <View
            style={[
              styles.circle,
              day.completed
                ? { backgroundColor: doneFill }
                : day.planned
                  ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong }
                  : { backgroundColor: colors.elevated },
              day.isToday && !day.completed ? { borderWidth: 2, borderStyle: 'solid', borderColor: colors.text } : null,
            ]}
          >
            {day.completed ? (
              <Check size={18} color={doneIcon} strokeWidth={3} />
            ) : (
              <Text variant="supportingStrong" color={day.isToday ? 'text' : day.planned ? 'textSecondary' : 'textTertiary'} tabular maxFontSizeMultiplier={1.2}>
                {dateNumber}
              </Text>
            )}
          </View>
        );
        const content = (
          <>
            <Text variant="meta" color={day.isToday ? 'text' : 'textSecondary'} weight={day.isToday ? 'bold' : undefined} maxFontSizeMultiplier={1.3}>
              {weekdayInitial(day.weekday)}
            </Text>
            {circle}
          </>
        );
        return onPressDay ? (
          <Pressable
            key={day.dayKey}
            accessibilityRole="button"
            accessibilityLabel={describe(day)}
            onPress={() => onPressDay(day)}
            style={styles.day}
          >
            {content}
          </Pressable>
        ) : (
          <View key={day.dayKey} accessible accessibilityLabel={describe(day)} style={styles.day}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xxs },
  day: { flex: 1, alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touch },
  circle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
