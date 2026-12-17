import { ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { foodArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import { portionLabel } from '@/features/nutrition/components/FoodRow';
import type { DiaryEntry } from '@/features/nutrition/types';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

/** One logged food: its picture, name, portion and calories. Opens the entry to edit it. */
export const EntryRow = memo(function EntryRow({ entry, hideCalories, onPress }: { entry: DiaryEntry; hideCalories: boolean; onPress: (entry: DiaryEntry) => void }) {
  const { colors } = useTheme();
  const kcal = entry.nutrients.energy_kcal;
  const portion = portionLabel(entry.food, entry.quantity);
  const kcalText = hideCalories ? null : kcal === undefined ? '–' : formatNumber(kcal);
  return (
    <Card
      onPress={() => onPress(entry)}
      accessibilityLabel={`${entry.food.name}${entry.food.brand ? `, ${entry.food.brand}` : ''}. ${portion}${kcalText ? `. ${kcal === undefined ? 'Calories not listed' : `${kcalText} kilocalories`}` : ''}`}
      accessibilityHint="Edit, move or remove"
      style={styles.row}
      testID={`entry-${entry.id}`}
    >
      <FoodArt kind={foodArtFor(entry.food.name)} size={48} />
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {entry.food.name}
        </Text>
        <Text variant="meta" color="textSecondary" numberOfLines={1}>
          {[entry.food.brand, portion].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {kcalText ? (
        <Text variant="supportingStrong" tabular color={kcal === undefined ? 'textTertiary' : 'text'}>
          {kcalText}
          {kcal === undefined ? '' : ' kcal'}
        </Text>
      ) : null}
      <ChevronRight size={18} color={colors.textTertiary} />
    </Card>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm, paddingLeft: SPACING.sm, paddingRight: SPACING.sm },
  text: { flex: 1, gap: 2 },
});
