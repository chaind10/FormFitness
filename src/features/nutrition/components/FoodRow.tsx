import type { FoodSource } from '@shared/food-model.ts';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/display';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { foodArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import { scaleNutrients } from '@/features/nutrition/logic/nutrients';
import type { FoodSnapshot } from '@/features/nutrition/types';
import { SIZES, SPACING } from '@/theme/tokens';

/** Rounds a serving count for display: 1, 1.5, 0.33. */
export function formatQuantity(quantity: number): string {
  return String(Math.round(quantity * 100) / 100);
}

/** "2 × 1 cup", or "155 g" for an amount that was weighed. */
export function portionLabel(food: Pick<FoodSnapshot, 'servingId' | 'servingLabel' | 'servingAmount' | 'baseUnit'>, quantity: number): string {
  if (food.servingId === 'amount' && quantity !== 1) return `${Math.round(quantity * food.servingAmount * 10) / 10} ${food.baseUnit}`;
  return quantity === 1 ? food.servingLabel : `${formatQuantity(quantity)} × ${food.servingLabel}`;
}

/** "2 × 1 cup · 240 kcal · 12 g protein". Calories are left out when hidden or unknown. */
export function portionSummary(food: FoodSnapshot, quantity: number, hideCalories: boolean): string {
  const amount = quantity * food.servingAmount;
  const n = Number.isFinite(amount) && amount >= 0 ? scaleNutrients(food.nutrientsPer100, amount) : {};
  const portion = portionLabel(food, quantity);
  const kcal = !hideCalories && n.energy_kcal !== undefined ? `${Math.round(n.energy_kcal)} kcal` : null;
  const protein = n.protein_g !== undefined ? `${Math.round(n.protein_g)} g protein` : null;
  return [portion, kcal, protein].filter(Boolean).join(' · ');
}

const SOURCE_BADGE: Partial<Record<FoodSource, { label: string; tone: 'accent' | 'progress' }>> = {
  custom: { label: 'Mine', tone: 'accent' },
  recipe: { label: 'Recipe', tone: 'progress' },
};

export interface FoodRowProps {
  title: string;
  brand?: string | null;
  subtitle: string;
  source: FoodSource;
  incomplete?: boolean;
  /** Short caution shown as a badge, such as an allergen check. */
  notice?: string | null;
  onPress: () => void;
  onQuickAdd?: () => void;
  quickAddLabel?: string;
  testID?: string;
}

export const FoodRow = memo(function FoodRow({ title, brand, subtitle, source, incomplete, notice, onPress, onQuickAdd, quickAddLabel, testID }: FoodRowProps) {
  const badge = SOURCE_BADGE[source];
  const spoken = [title, brand, subtitle, incomplete ? 'Some nutrition values are missing' : null, notice].filter(Boolean).join('. ');
  return (
    <Card padded={false} style={styles.card}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens the food to choose the serving"
        onPress={onPress}
        pressedOverlay
        pressedScale={1}
        style={styles.main}
        testID={testID}
      >
        <FoodArt kind={foodArtFor(title)} size={56} />
        <View style={styles.text}>
          <View style={styles.titleRow}>
            <Text variant="bodyStrong" numberOfLines={2} style={styles.shrink}>
              {title}
            </Text>
            {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
          </View>
          {brand ? (
            <Text variant="supporting" color="textSecondary" numberOfLines={1}>
              {brand}
            </Text>
          ) : null}
          <Text variant="meta" color="textSecondary" numberOfLines={2}>
            {incomplete ? `${subtitle} · values missing` : subtitle}
          </Text>
          {notice ? <Badge label={notice} tone="motivation" style={styles.notice} /> : null}
          <Text variant="meta" weight="bold" color="accentText">
            Edit
          </Text>
        </View>
      </PressableScale>
      {onQuickAdd ? (
        <Button label="Add" size="compact" onPress={onQuickAdd} accessibilityLabel={quickAddLabel ?? `Add ${title}`} style={styles.add} testID={testID ? `${testID}-add` : undefined} />
      ) : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.xs, overflow: 'hidden' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.sm, minHeight: SIZES.touch },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  shrink: { flexShrink: 1 },
  notice: { alignSelf: 'flex-start', marginTop: SPACING.xxs },
  add: { minWidth: 64, marginRight: SPACING.sm, alignSelf: 'center' },
});
