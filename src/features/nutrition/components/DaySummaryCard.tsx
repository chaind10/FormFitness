import { ChevronRight, EyeOff, Target } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/controls';
import { Eyebrow } from '@/components/ui/display';
import { Text, type TextColor } from '@/components/ui/Text';
import type { StoredTargets } from '@/features/goals/types';
import { MACROS } from '@/features/nutrition/components/NutritionFacts';
import type { NutrientTotals } from '@/features/nutrition/logic/nutrients';
import { useTheme } from '@/theme/ThemeProvider';
import { SIZES, SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

export interface DaySummaryCardProps {
  totals: NutrientTotals;
  targets: StoredTargets | null;
  hideCalories: boolean;
  onSetTargets?: () => void;
  /** Opens the day's vitamins, minerals and other nutrients. */
  onViewNutrients?: () => void;
  testID?: string;
}

/** Each macro's figure is written in its series colour, as in the designs (the text variants meet 4.5:1). */
const MACRO_TEXT: Record<(typeof MACROS)[number]['key'], TextColor> = {
  protein_g: 'progressText',
  carbs_g: 'motivationText',
  fat_g: 'hydrationText',
};

/** Remaining or over, stated as information; going over is never treated as a failure. */
export function remainingText(value: number, target: number, unit: string): string {
  const diff = Math.round(target - value);
  if (diff > 0) return `${formatNumber(diff)} ${unit} left`;
  if (diff === 0) return 'Right on target';
  return `${formatNumber(-diff)} ${unit} over target`;
}

/** "Energy intake": calories and macros for one day, compared with the targets that applied that day. */
export function DaySummaryCard({ totals, targets, hideCalories, onSetTargets, onViewNutrients, testID }: DaySummaryCardProps) {
  const { colors } = useTheme();
  const n = totals.totals;
  const kcal = n.energy_kcal ?? 0;
  const kcalTarget = targets?.trackCalories ? targets.caloriesKcal : null;
  const missingKcal = totals.missing.energy_kcal ?? 0;
  const macroTargets = targets?.trackMacros ? { protein_g: targets.proteinG, carbs_g: targets.carbsG, fat_g: targets.fatG } : null;
  const noTargets = !targets || (!targets.trackCalories && !targets.trackMacros);

  return (
    <Card style={styles.card} testID={testID}>
      <View style={styles.headRow}>
        <Eyebrow label={hideCalories ? 'Macros' : 'Energy intake'} />
        {!hideCalories && kcalTarget ? (
          <Text variant="meta" color="textSecondary" testID="kcal-remaining">
            {remainingText(kcal, kcalTarget, 'kcal')}
          </Text>
        ) : null}
      </View>

      {hideCalories ? (
        <View style={styles.hiddenRow} accessible accessibilityLabel="Calories are hidden in your privacy settings">
          <EyeOff size={18} color={colors.textSecondary} />
          <Text variant="supporting" color="textSecondary">
            Calories hidden
          </Text>
        </View>
      ) : (
        <View style={styles.block}>
          <Text variant="title" tabular accessibilityLabel={`${formatNumber(kcal)} kilocalories${kcalTarget ? ` of ${formatNumber(kcalTarget)}` : ''}`}>
            {formatNumber(kcal)}
            {kcalTarget ? ` / ${formatNumber(kcalTarget)}` : ''} kcal
          </Text>
          {kcalTarget ? (
            <ProgressBar ratio={kcal / kcalTarget} tone="accent" accessibilityLabel="Calories" valueText={`${Math.round((kcal / kcalTarget) * 100)} percent of target`} />
          ) : null}
          {missingKcal > 0 ? (
            <Text variant="meta" color="textTertiary">
              {missingKcal === 1 ? "1 food doesn't" : `${missingKcal} foods don't`} list calories, so the real total may be higher.
            </Text>
          ) : null}
        </View>
      )}

      <View style={styles.macros}>
        {MACROS.map((m) => {
          const value = n[m.key] ?? 0;
          const target = macroTargets?.[m.key] ?? null;
          return (
            <View
              key={m.key}
              style={styles.macro}
              accessible
              accessibilityLabel={`${m.label}: ${formatNumber(value)} grams${target ? ` of ${formatNumber(target)}` : ''}`}
              testID={`macro-${m.key}`}
            >
              <Text variant="supportingStrong" color={MACRO_TEXT[m.key]} tabular numberOfLines={1}>
                {m.label} {formatNumber(value)} g
              </Text>
              {target ? (
                <Text variant="meta" color="textSecondary" tabular>
                  of {formatNumber(target)} g
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {noTargets && onSetTargets ? (
        <Button label="Set daily targets" icon={Target} variant="ghost" size="compact" onPress={onSetTargets} style={styles.link} testID="set-targets" />
      ) : null}
      {onViewNutrients ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View micronutrients"
          accessibilityHint="Vitamins, minerals and the rest of the day's nutrients"
          onPress={onViewNutrients}
          hitSlop={4}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
          testID="view-nutrients"
        >
          <Text variant="supportingStrong" color="accentText">
            View micronutrients
          </Text>
          <ChevronRight size={16} color={colors.accentText} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  block: { gap: SPACING.sm },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  macros: { flexDirection: 'row', gap: SPACING.sm },
  macro: { flex: 1, gap: 2 },
  link: { alignSelf: 'flex-start' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', minHeight: SIZES.touch, marginVertical: -SPACING.sm },
  pressed: { opacity: 0.6 },
});
