import { router } from 'expo-router';
import { Flame } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { WeekCalendar } from '@/components/charts/WeekCalendar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import type { ConsistencyDay } from '@/features/progress/logic/progress';
import { SPACING } from '@/theme/tokens';

export interface WeekCardProps {
  days: readonly ConsistencyDay[];
  done: number;
  target: number;
  streakWeeks: number;
}

/** "Your week": which days you trained, progress toward the weekly goal, and the streak. */
export function WeekCard({ days, done, target, streakWeeks }: WeekCardProps) {
  const met = done >= target;
  const remaining = Math.max(0, target - done);
  return (
    <Card style={styles.card} testID="today-week">
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text variant="cardTitle">Your week</Text>
          <Text variant="supporting" color="textSecondary">
            {met ? `Weekly goal reached: ${done} ${done === 1 ? 'workout' : 'workouts'}.` : `${done} of ${target} workouts · ${remaining} to go`}
          </Text>
        </View>
        {streakWeeks > 0 ? <Badge label={`${streakWeeks} wk streak`} tone="motivation" icon={Flame} /> : null}
      </View>
      <WeekCalendar days={days} onPressDay={(day) => (day.completed ? router.navigate('/workout/history') : undefined)} testID="week-calendar" />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
});
