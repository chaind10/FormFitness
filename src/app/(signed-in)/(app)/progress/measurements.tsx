import { EyeOff, Plus, Ruler } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState, ErrorState, ListRow, LoadingState, StatTile } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useProfile } from '@/features/profile/hooks';
import { MeasurementSheet } from '@/features/progress/components/MeasurementSheet';
import { measurementSummary } from '@/features/progress/logic/measurement-form';
import { useMeasurements } from '@/features/progress/hooks';
import type { BodyMeasurement } from '@/features/progress/types';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatDayInHistory, toDayKey, type DayKey } from '@/utils/dates';
import { formatLength, formatNumber, formatWeight } from '@/utils/units';

type Editing = { measurement: BodyMeasurement | null } | null;

/** The newest record that has a value for the given field. */
function latestWith<K extends 'weightKg' | 'bodyFatPct' | 'waistCm'>(newestFirst: readonly BodyMeasurement[], key: K): BodyMeasurement | null {
  return newestFirst.find((m) => m[key] !== null) ?? null;
}

export default function MeasurementsScreen() {
  const today = toDayKey();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const profile = useProfile();
  const unitSystem = profile.data?.unitSystem ?? 'metric';
  const hideWeight = profile.data?.privacy.hideWeight ?? false;
  const list = useMeasurements();
  const [editing, setEditing] = useState<Editing>(null);

  const newestFirst = [...(list.data ?? [])].reverse();
  const byDay = new Map<DayKey, BodyMeasurement>(newestFirst.map((m) => [m.dayKey, m]));
  const latestWeight = latestWith(newestFirst, 'weightKg');
  const latestFat = latestWith(newestFirst, 'bodyFatPct');
  const latestWaist = latestWith(newestFirst, 'waistCm');

  const header = (
    <View style={styles.summary}>
      <View style={styles.tiles}>
        <StatTile
          label="Weight"
          value={latestWeight?.weightKg == null ? '—' : hideWeight ? 'Hidden' : formatWeight(latestWeight.weightKg, unitSystem)}
          caption={latestWeight ? formatDayInHistory(latestWeight.dayKey, today) : 'Not logged'}
          tone="accent"
          style={styles.tile}
          testID="latest-weight"
        />
        <StatTile
          label="Body fat"
          value={latestFat?.bodyFatPct == null ? '—' : `${formatNumber(latestFat.bodyFatPct, 1)}%`}
          caption={latestFat ? formatDayInHistory(latestFat.dayKey, today) : 'Not logged'}
          tone="progress"
          style={styles.tile}
          testID="latest-bodyfat"
        />
        <StatTile
          label="Waist"
          value={latestWaist?.waistCm == null ? '—' : formatLength(latestWaist.waistCm, unitSystem)}
          caption={latestWaist ? formatDayInHistory(latestWaist.dayKey, today) : 'Not logged'}
          tone="hydration"
          style={styles.tile}
          testID="latest-waist"
        />
      </View>
      {hideWeight ? (
        <View style={styles.hiddenNote} accessible>
          <EyeOff size={16} color={colors.textSecondary} />
          <Text variant="supporting" color="textSecondary" style={styles.flex}>
            Weight numbers are hidden. You can change this in Profile, Privacy.
          </Text>
        </View>
      ) : null}
      <Text variant="label" color="textSecondary" accessibilityRole="header" style={styles.historyTitle}>
        History
      </Text>
    </View>
  );

  return (
    <Screen scroll={false} testID="measurements-screen">
      <ScreenHeader
        title="Measurements"
        back
        right={
          <IconButton icon={Plus} accessibilityLabel="Add measurements" variant="tonal" onPress={() => setEditing({ measurement: null })} testID="add-measurement" />
        }
      />
      {list.isError ? (
        <ErrorState message="Your measurements could not be loaded." onRetry={() => void list.refetch()} />
      ) : list.isPending || profile.isPending ? (
        <LoadingState />
      ) : newestFirst.length === 0 ? (
        <EmptyState
          icon={Ruler}
          title="No measurements yet"
          message="Log your weight, body fat or waist to see how things change over time. Every entry is optional."
          actionLabel="Add measurements"
          onAction={() => setEditing({ measurement: null })}
          testID="measurements-empty"
        />
      ) : (
        <FlatList
          data={newestFirst}
          keyExtractor={(m) => m.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => (
            <ListRow
              title={formatDayInHistory(item.dayKey, today)}
              subtitle={[measurementSummary(item, unitSystem, hideWeight), item.notes].filter(Boolean).join('\n')}
              onPress={() => setEditing({ measurement: item })}
              chevron
              testID={`measurement-${item.dayKey}`}
            />
          )}
          contentContainerStyle={{ paddingBottom: insets.bottom + SPACING.xl }}
          initialNumToRender={16}
          windowSize={9}
          testID="measurement-list"
        />
      )}
      <MeasurementSheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        measurement={editing?.measurement ?? null}
        byDay={byDay}
        today={today}
        unitSystem={unitSystem}
        hideWeight={hideWeight}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: SPACING.md, paddingBottom: SPACING.xs },
  tiles: { flexDirection: 'row', gap: SPACING.sm },
  tile: { flex: 1 },
  hiddenNote: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'center' },
  historyTitle: { marginTop: SPACING.xs },
  flex: { flex: 1 },
});
