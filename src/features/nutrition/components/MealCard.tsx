import { ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { mealArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import type { NutrientTotals } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

export interface MealCardProps {
  mealKey: string;
  name: string;
  entries: readonly DiaryEntry[];
  totals: NutrientTotals | undefined;
  hideCalories: boolean;
  /** Opens the meal: its foods, with editing, copying and clearing. */
  onOpen: (mealKey: string) => void;
  /** Adds food to an empty meal. */
  onAdd: (mealKey: string) => void;
}

/** "540 kcal · 31 g protein". Calories are left out when hidden. */
export function mealSummary(totals: NutrientTotals | undefined, hideCalories: boolean): string {
  const n = totals?.totals ?? {};
  const parts: string[] = [];
  if (!hideCalories && n.energy_kcal !== undefined) parts.push(`${formatNumber(n.energy_kcal)} kcal`);
  if (n.protein_g !== undefined) parts.push(`${formatNumber(n.protein_g)} g protein`);
  return parts.join(' · ');
}

/** "Banana & Rolled oats", or "Banana, Rolled oats & 2 more". */
export function mealFoodsText(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' & ');
  return `${names.slice(0, 2).join(', ')} & ${names.length - 2} more`;
}

/** One meal in the food diary: its picture, what's in it, and its calories. Opens the meal. */
export const MealCard = memo(function MealCard({ mealKey, name, entries, totals, hideCalories, onOpen, onAdd }: MealCardProps) {
  const { colors } = useTheme();
  const empty = entries.length === 0;
  const foods = mealFoodsText(entries.map((e) => e.food.name));
  const summary = empty ? '' : mealSummary(totals, hideCalories);
  const art = mealArtFor(
    mealKey,
    entries.map((e) => ({ name: e.food.name, kcal: e.nutrients.energy_kcal })),
  );
  const spokenSummary = summary.replace(/\bkcal\b/, 'kilocalories');
  return (
    <Card
      onPress={() => (empty ? onAdd(mealKey) : onOpen(mealKey))}
      accessibilityLabel={empty ? `${name}: nothing logged yet` : `${name}: ${foods}${spokenSummary ? `. ${spokenSummary}` : ''}`}
      accessibilityHint={empty ? `Adds food to ${name}` : `Shows the foods in ${name} to edit, copy or remove`}
      style={styles.card}
      testID={`meal-${mealKey}`}
    >
      <FoodArt kind={art} size={64} style={empty ? styles.faded : undefined} />
      <View style={styles.text}>
        <Text variant="cardTitle" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="supporting" color="textSecondary" numberOfLines={1}>
          {empty ? 'Nothing logged yet' : foods}
        </Text>
        {summary ? (
          <Text variant="meta" color="textTertiary" tabular numberOfLines={1}>
            {summary}
          </Text>
        ) : null}
      </View>
      <View style={styles.action}>
        <Text variant="supportingStrong" color="accentText">
          {empty ? 'Add' : 'Edit'}
        </Text>
        <ChevronRight size={16} color={colors.accentText} strokeWidth={2.4} />
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm, paddingLeft: SPACING.sm },
  faded: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', paddingTop: SPACING.xxs },
});
