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
 * Seven-day consistency strip, as in the designs: a box per day under its initial. Finished days
 * show a check mark, today is highlighted, planned days still ahead have a dashed outline and other
 * days are quiet. A missed plan is never shown as a failure.
 */
export function WeekCalendar({ days, onPressDay, testID }: WeekCalendarProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.row} testID={testID} accessibilityRole="list">
      {days.map((day) => {
        const dateNumber = dayKeyToDate(day.dayKey).getDate();
        const box = (
          <View
            style={[
              styles.box,
              { backgroundColor: day.completed || day.isToday ? colors.accentMuted : colors.elevated },
              // Only what is still ahead is outlined: a past plan that didn't happen is never shown as a miss.
              day.planned && day.isFuture && !day.completed ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong } : null,
              day.isToday && !day.completed ? { borderWidth: 1.5, borderColor: colors.accentText } : null,
            ]}
          >
            {day.completed ? (
              <Check size={16} color={colors.accentText} strokeWidth={3} />
            ) : (
              <Text
                variant="supportingStrong"
                color={day.isToday ? 'accentText' : day.planned && day.isFuture ? 'text' : 'textSecondary'}
                weight={day.isToday ? 'bold' : undefined}
                tabular
                maxFontSizeMultiplier={1.2}
              >
                {dateNumber}
              </Text>
            )}
          </View>
        );
        const content = (
          <>
            <Text variant="meta" color={day.isToday ? 'accentText' : 'textSecondary'} weight={day.isToday ? 'bold' : undefined} maxFontSizeMultiplier={1.3}>
              {weekdayInitial(day.weekday)}
            </Text>
            {box}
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
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xs - 2 },
  day: { flex: 1, alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touch },
  box: { alignSelf: 'stretch', height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
