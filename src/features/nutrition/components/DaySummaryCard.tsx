import { EyeOff, Target } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/controls';
import { Text } from '@/components/ui/Text';
import type { StoredTargets } from '@/features/goals/types';
import { MACROS } from '@/features/nutrition/components/NutritionFacts';
import type { NutrientTotals } from '@/features/nutrition/logic/nutrients';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

export interface DaySummaryCardProps {
  totals: NutrientTotals;
  targets: StoredTargets | null;
  hideCalories: boolean;
  onSetTargets?: () => void;
  testID?: string;
}

/** Remaining or over, stated as information; going over is never treated as a failure. */
export function remainingText(value: number, target: number, unit: string): string {
  const diff = Math.round(target - value);
  if (diff > 0) return `${formatNumber(diff)} ${unit} left`;
  if (diff === 0) return 'Right on target';
  return `${formatNumber(-diff)} ${unit} over target`;
}

/** Calories and macros for one day, compared with the targets that applied on that day. */
export function DaySummaryCard({ totals, targets, hideCalories, onSetTargets, testID }: DaySummaryCardProps) {
  const { colors } = useTheme();
  const n = totals.totals;
  const kcal = n.energy_kcal ?? 0;
  const kcalTarget = targets?.trackCalories ? targets.caloriesKcal : null;
  const missingKcal = totals.missing.energy_kcal ?? 0;
  const macroTargets = targets?.trackMacros ? { protein_g: targets.proteinG, carbs_g: targets.carbsG, fat_g: targets.fatG } : null;
  const noTargets = !targets || (!targets.trackCalories && !targets.trackMacros);

  return (
    <Card style={styles.card} testID={testID}>
      {hideCalories ? (
        <View style={styles.hiddenRow} accessible accessibilityLabel="Calories are hidden in your privacy settings">
          <EyeOff size={18} color={colors.textSecondary} />
          <Text variant="supporting" color="textSecondary">
            Calories hidden
          </Text>
        </View>
      ) : (
        <View style={styles.block}>
          <View style={styles.headRow}>
            <Text variant="supportingStrong" color="textSecondary">
              Calories
            </Text>
            {kcalTarget ? (
              <Text variant="supporting" color="textSecondary" testID="kcal-remaining">
                {remainingText(kcal, kcalTarget, 'kcal')}
              </Text>
            ) : null}
          </View>
          <Text variant="title" tabular accessibilityLabel={`${formatNumber(kcal)} kilocalories${kcalTarget ? ` of ${formatNumber(kcalTarget)}` : ''}`}>
            {formatNumber(kcal)}
            <Text variant="body" color="textSecondary">
              {kcalTarget ? ` / ${formatNumber(kcalTarget)} kcal` : ' kcal'}
            </Text>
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
            <View key={m.key} style={styles.macro}>
              <Text variant="meta" color="textSecondary">
                {m.label}
              </Text>
              <Text variant="bodyStrong" tabular>
                {formatNumber(value)}
                <Text variant="meta" color="textSecondary">
                  {target ? ` / ${formatNumber(target)} g` : ' g'}
                </Text>
              </Text>
              {target ? (
                <ProgressBar ratio={value / target} tone={m.tone} height={6} accessibilityLabel={m.label} valueText={`${formatNumber(value)} of ${formatNumber(target)} grams`} />
              ) : null}
            </View>
          );
        })}
      </View>

      {noTargets && onSetTargets ? (
        <Button label="Set daily targets" icon={Target} variant="ghost" size="compact" onPress={onSetTargets} style={styles.link} testID="set-targets" />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  block: { gap: SPACING.xs },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  hiddenRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  macros: { flexDirection: 'row', gap: SPACING.md },
  macro: { flex: 1, gap: SPACING.xxs },
  link: { alignSelf: 'flex-start' },
});
