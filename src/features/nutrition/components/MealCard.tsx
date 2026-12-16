import { MoreHorizontal, Plus } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Divider } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { portionLabel } from '@/features/nutrition/components/FoodRow';
import type { NutrientTotals } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

export interface MealCardProps {
  mealKey: string;
  name: string;
  entries: readonly DiaryEntry[];
  totals: NutrientTotals | undefined;
  hideCalories: boolean;
  onAdd: (mealKey: string) => void;
  onOpenEntry: (entry: DiaryEntry) => void;
  onMenu: (mealKey: string) => void;
}

function mealSummary(totals: NutrientTotals | undefined, hideCalories: boolean): string {
  const n = totals?.totals ?? {};
  const parts: string[] = [];
  if (!hideCalories && n.energy_kcal !== undefined) parts.push(`${formatNumber(n.energy_kcal)} kcal`);
  if (n.protein_g !== undefined) parts.push(`${formatNumber(n.protein_g)} g protein`);
  return parts.join(' · ');
}

export const MealCard = memo(function MealCard({ mealKey, name, entries, totals, hideCalories, onAdd, onOpenEntry, onMenu }: MealCardProps) {
  const summary = entries.length > 0 ? mealSummary(totals, hideCalories) : '';
  return (
    <Card padded={false} style={styles.card} testID={`meal-${mealKey}`}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="cardTitle" accessibilityRole="header">
            {name}
          </Text>
          {summary ? (
            <Text variant="meta" color="textSecondary">
              {summary}
            </Text>
          ) : null}
        </View>
        {entries.length > 0 ? (
          <IconButton icon={MoreHorizontal} accessibilityLabel={`${name} options`} onPress={() => onMenu(mealKey)} testID={`meal-${mealKey}-menu`} />
        ) : null}
        <IconButton icon={Plus} variant="tonal" accessibilityLabel={`Add food to ${name}`} onPress={() => onAdd(mealKey)} testID={`meal-${mealKey}-add`} />
      </View>
      {entries.length === 0 ? (
        <Button label="Add food" variant="ghost" size="compact" onPress={() => onAdd(mealKey)} style={styles.emptyButton} accessibilityLabel={`Add food to ${name}`} />
      ) : (
        entries.map((entry, i) => (
          <View key={entry.id}>
            {i > 0 ? <Divider inset={SPACING.md} /> : null}
            <EntryRow entry={entry} hideCalories={hideCalories} onPress={onOpenEntry} />
          </View>
        ))
      )}
    </Card>
  );
});

const EntryRow = memo(function EntryRow({ entry, hideCalories, onPress }: { entry: DiaryEntry; hideCalories: boolean; onPress: (entry: DiaryEntry) => void }) {
  const kcal = entry.nutrients.energy_kcal;
  const portion = portionLabel(entry.food, entry.quantity);
  const kcalText = hideCalories ? null : kcal === undefined ? '–' : formatNumber(kcal);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${entry.food.name}${entry.food.brand ? `, ${entry.food.brand}` : ''}. ${portion}${kcalText ? `. ${kcal === undefined ? 'Calories not listed' : `${kcalText} kilocalories`}` : ''}`}
      accessibilityHint="Edit, move or remove"
      onPress={() => onPress(entry)}
      pressedOverlay
      pressedScale={1}
      style={styles.entry}
      testID={`entry-${entry.id}`}
    >
      <View style={styles.flex}>
        <Text variant="body" numberOfLines={1}>
          {entry.food.name}
        </Text>
        <Text variant="meta" color="textSecondary" numberOfLines={1}>
          {[entry.food.brand, portion].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {kcalText ? (
        <Text variant="supportingStrong" tabular color={kcal === undefined ? 'textTertiary' : 'text'}>
          {kcalText}
        </Text>
      ) : null}
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, paddingLeft: SPACING.md, paddingRight: SPACING.sm, paddingVertical: SPACING.sm },
  flex: { flex: 1, gap: 2 },
  emptyButton: { alignSelf: 'flex-start', marginLeft: SPACING.xs, marginBottom: SPACING.xs },
  entry: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: SIZES.touch + 8, borderRadius: RADII.sm },
});
