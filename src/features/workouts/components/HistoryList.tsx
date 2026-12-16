import { router } from 'expo-router';
import { History } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Divider, EmptyState, ListRow } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { sessionDayKey } from '@/features/progress/logic/progress';
import { formatVolumeKg } from '@/features/workouts/format';
import { summarizeSession } from '@/features/workouts/logic/performance';
import type { WorkoutSession } from '@/features/workouts/types';
import { SPACING } from '@/theme/tokens';
import { formatDayShort, relativeDayLabel, startOfWeek, toDayKey, type Weekday } from '@/utils/dates';
import { formatDurationWords, type UnitSystem } from '@/utils/units';

export interface HistoryListProps {
  sessions: readonly WorkoutSession[];
  unitSystem: UnitSystem;
  weekStartsOn: Weekday;
  canLoadMore: boolean;
  onLoadMore: () => void;
  loadingMore: boolean;
}

/** Completed workouts grouped by week, newest first. */
export function HistoryList({ sessions, unitSystem, weekStartsOn, canLoadMore, onLoadMore, loadingMore }: HistoryListProps) {
  const today = toDayKey();
  const groups = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      const week = startOfWeek(sessionDayKey(s), weekStartsOn);
      map.set(week, [...(map.get(week) ?? []), s]);
    }
    return [...map.entries()];
  }, [sessions, weekStartsOn]);

  if (sessions.length === 0) {
    return <EmptyState icon={History} title="No workouts yet" message="Finished workouts appear here with your sets, volume and records." compact />;
  }

  const thisWeek = startOfWeek(today, weekStartsOn);
  return (
    <View style={styles.root}>
      {groups.map(([week, list]) => (
        <View key={week} style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            {week === thisWeek ? 'This week' : `Week of ${formatDayShort(week as ReturnType<typeof toDayKey>)}`}
          </Text>
          <Card padded={false}>
            {list.map((s, i) => {
              const summary = summarizeSession(s);
              const day = sessionDayKey(s);
              return (
                <View key={s.id}>
                  {i > 0 ? <Divider inset={SPACING.md} /> : null}
                  <ListRow
                    title={s.name}
                    subtitle={`${relativeDayLabel(day, today)} · ${formatDurationWords(summary.durationSeconds)} · ${summary.workingSets} sets${summary.volumeKg > 0 ? ` · ${formatVolumeKg(summary.volumeKg, unitSystem)}` : ''}`}
                    onPress={() => router.push(`/workout/${s.id}`)}
                    testID={`history-${s.id}`}
                  />
                </View>
              );
            })}
          </Card>
        </View>
      ))}
      {canLoadMore ? <Button label="Show older workouts" variant="outline" loading={loadingMore} onPress={onLoadMore} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.lg },
  group: { gap: SPACING.xs },
});
