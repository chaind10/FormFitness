import { router, useLocalSearchParams } from 'expo-router';
import { Sprout } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Divider, EmptyState, ErrorState, Skeleton } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatNutrient } from '@/features/nutrition/components/NutritionFacts';
import { parseDiaryDay } from '@/features/nutrition/diary-target';
import { useDiaryDay } from '@/features/nutrition/hooks';
import { coverageNote, micronutrientSections, type MicronutrientRow } from '@/features/nutrition/logic/micronutrients';
import { sumNutrients } from '@/features/nutrition/logic/nutrients';
import { SPACING } from '@/theme/tokens';
import { formatDayMedium, relativeDayLabel, toDayKey } from '@/utils/dates';

/** "View micronutrients": the day's fibre, sugars, fats, minerals and vitamins. */
export default function DayNutrientsScreen() {
  const params = useLocalSearchParams<{ day?: string }>();
  const today = toDayKey();
  const day = parseDiaryDay(params.day, today);
  const diary = useDiaryDay(day);
  const entries = diary.data ?? [];
  const totals = sumNutrients(entries.map((e) => e.nutrients));
  const sections = micronutrientSections(totals);
  const dayLabel = day === today ? 'Today' : formatDayMedium(day);

  return (
    <Screen testID="nutrients-screen">
      <ScreenHeader
        title="Micronutrients."
        subtitle={entries.length > 0 ? `${dayLabel} · from ${entries.length} ${entries.length === 1 ? 'food' : 'foods'}` : dayLabel}
        back
        backLabel="Nutrition"
      />

      {diary.isError ? (
        <ErrorState message="This day's nutrients could not be loaded." onRetry={() => void diary.refetch()} />
      ) : diary.isPending ? (
        <View style={styles.stack}>
          <Skeleton height={160} radius={16} />
          <Skeleton height={220} radius={16} />
        </View>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title="Nothing logged yet"
          message={`Vitamins, minerals and fibre add up here as you log food ${relativeDayLabel(day, today).toLowerCase()}.`}
          actionLabel="Add food"
          onAction={() => router.push({ pathname: '/food/search', params: { day } })}
          testID="nutrients-empty"
        />
      ) : (
        <View style={styles.stack}>
          {sections.map((section) => (
            <Card key={section.title} style={styles.card} testID={`nutrients-${section.title.split(' ')[0]!.toLowerCase()}`}>
              <Text variant="cardTitle" accessibilityRole="header">
                {section.title}
              </Text>
              {section.rows.map((row, i) => (
                <View key={row.key}>
                  {i > 0 ? <Divider /> : null}
                  <NutrientRowView row={row} />
                </View>
              ))}
            </Card>
          ))}
          <Text variant="meta" color="textTertiary" testID="nutrients-note">
            Totals count only the foods that list each nutrient, so they can be lower than what you ate. % DV is the Daily Value printed on US
            nutrition labels for adults; it is a label reference, not a personal target.
          </Text>
        </View>
      )}
    </Screen>
  );
}

function NutrientRowView({ row }: { row: MicronutrientRow }) {
  const note = coverageNote(row);
  const value = row.value === null ? null : formatNutrient(row.key, row.value);
  const spoken = [
    `${row.label}: ${value ?? 'not listed'}`,
    row.percentDailyValue !== null ? `${row.percentDailyValue} percent of the label Daily Value` : null,
    note,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <View accessible accessibilityLabel={spoken} style={styles.row} testID={`nutrient-${row.key}`}>
      <View style={styles.flex}>
        <Text variant="body">{row.label}</Text>
        {note ? (
          <Text variant="meta" color="textTertiary">
            {note}
          </Text>
        ) : null}
      </View>
      <View style={styles.value}>
        <Text variant="bodyStrong" tabular color={value ? 'text' : 'textTertiary'}>
          {value ?? '–'}
        </Text>
        {row.percentDailyValue !== null ? (
          <Text variant="meta" color="textSecondary" tabular>
            {row.percentDailyValue}% DV
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  card: { gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48, paddingVertical: SPACING.xs },
  flex: { flex: 1, gap: 2 },
  value: { alignItems: 'flex-end', gap: 2 },
});
