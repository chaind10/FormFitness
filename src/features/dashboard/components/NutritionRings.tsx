import { router } from 'expo-router';
import { EyeOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ProgressRing } from '@/components/charts/ProgressRing';
import type { MeterTone } from '@/components/ui/controls';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { formatNumber, formatVolume, mlToFlOz, type UnitSystem } from '@/utils/units';

export interface RingDatum {
  key: 'calories' | 'protein' | 'water';
  label: string;
  tone: MeterTone;
  value: number;
  /** null: no target (or not tracked). */
  target: number | null;
  /** Hidden by the person's privacy settings. */
  hidden: boolean;
  unit: string;
  /** Display text for the value and target. */
  valueText: string;
  targetText: string | null;
}

/** A usable target: a positive, finite number. Zero or a broken value means "no target". */
function positiveTarget(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isFinite(value) && value > 0 ? value : null;
}

export function buildRings(params: {
  caloriesKcal: number;
  proteinG: number;
  waterMl: number;
  targets: { caloriesKcal: number | null; proteinG: number | null; waterMl: number | null; trackCalories: boolean; trackMacros: boolean; trackWater: boolean } | null;
  hideCalories: boolean;
  unitSystem: UnitSystem;
}): RingDatum[] {
  const t = params.targets;
  const imperial = params.unitSystem === 'imperial';
  const kcalTarget = t?.trackCalories ? positiveTarget(t.caloriesKcal) : null;
  const proteinTarget = t?.trackMacros ? positiveTarget(t.proteinG) : null;
  const waterMlTarget = t?.trackWater ? positiveTarget(t.waterMl) : null;
  const waterValue = imperial ? Math.round(mlToFlOz(params.waterMl)) : params.waterMl;
  const waterTarget = waterMlTarget === null ? null : imperial ? Math.round(mlToFlOz(waterMlTarget)) : waterMlTarget;
  return [
    {
      // A hidden ring carries no amount or target at all, so no code path can show them by mistake.
      key: 'calories',
      label: 'Calories',
      tone: 'accent',
      value: params.hideCalories ? 0 : params.caloriesKcal,
      target: params.hideCalories ? null : kcalTarget,
      hidden: params.hideCalories,
      unit: 'kcal',
      valueText: params.hideCalories ? '' : formatNumber(params.caloriesKcal),
      targetText: params.hideCalories || kcalTarget === null ? null : `${formatNumber(kcalTarget)} kcal`,
    },
    {
      key: 'protein',
      label: 'Protein',
      tone: 'progress',
      value: params.proteinG,
      target: proteinTarget,
      hidden: false,
      unit: 'g',
      valueText: formatNumber(params.proteinG),
      targetText: proteinTarget === null ? null : `${formatNumber(proteinTarget)} g`,
    },
    {
      key: 'water',
      label: 'Water',
      tone: 'hydration',
      value: waterValue,
      target: waterTarget,
      hidden: false,
      unit: imperial ? 'fl oz' : 'ml',
      valueText: imperial ? formatNumber(waterValue) : params.waterMl >= 1000 ? formatNumber(params.waterMl / 1000, 2) : formatNumber(params.waterMl),
      targetText: waterMlTarget === null ? null : formatVolume(waterMlTarget, params.unitSystem),
    },
  ];
}

/** What a screen reader says for one ring. A hidden ring never says its amount. */
export function spokenValue(r: RingDatum): string {
  if (r.hidden) return `${r.label} hidden`;
  const unitWord = r.unit === 'kcal' ? 'kilocalories' : r.unit === 'g' ? 'grams' : r.unit === 'ml' ? 'millilitres' : 'fluid ounces';
  const amount = r.key === 'water' && r.unit === 'ml' ? `${formatNumber(r.value)} ${unitWord}` : `${r.valueText} ${unitWord}`;
  if (r.target === null || r.target <= 0 || r.targetText === null) return `${amount}, no target set`;
  const pct = Math.round((r.value / r.target) * 100);
  return `${amount} of ${r.targetText}, ${pct} percent`;
}

/** Calories, protein and water for today. Going over a target is shown as information only. */
export function NutritionRings({ rings, emptyDay }: { rings: RingDatum[]; emptyDay: boolean }) {
  const { colors } = useTheme();
  const noTargets = rings.every((r) => r.target === null && !r.hidden);
  return (
    <Card
      onPress={() => router.navigate('/nutrition')}
      accessibilityLabel={`Today's nutrition. ${rings.map(spokenValue).join('. ')}`}
      accessibilityHint="Opens your food diary"
      testID="today-rings"
      style={styles.card}
    >
      <View style={styles.row}>
        {rings.map((r) => {
          const waterInLitres = r.key === 'water' && r.unit === 'ml' && r.value >= 1000;
          return (
            <View key={r.key} style={styles.item}>
              <ProgressRing value={r.hidden ? null : r.value} target={r.target} tone={r.tone} hidden={r.hidden} size={96} strokeWidth={9} accessibilityLabel={r.label} valueText={spokenValue(r)} testID={`ring-${r.key}`}>
                {r.hidden ? (
                  <EyeOff size={20} color={colors.textSecondary} />
                ) : (
                  <View style={styles.center}>
                    <Text variant="cardTitle" weight="bold" tabular numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                      {r.valueText}
                    </Text>
                    <Text variant="meta" color="textSecondary" maxFontSizeMultiplier={1.2}>
                      {waterInLitres ? 'L' : r.unit}
                    </Text>
                  </View>
                )}
              </ProgressRing>
              <View style={styles.caption}>
                <Text variant="supportingStrong">{r.label}</Text>
                <Text variant="meta" color="textSecondary" align="center" numberOfLines={2}>
                  {r.hidden ? 'Hidden' : r.targetText ? `of ${r.targetText}` : 'No target'}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      {emptyDay ? (
        <Text variant="supporting" color="textSecondary" align="center">
          Nothing logged yet today. Tap a ring to open your diary.
        </Text>
      ) : noTargets ? (
        <Text variant="supporting" color="textSecondary" align="center">
          Set targets in Profile to see progress toward them.
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xs },
  item: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  center: { alignItems: 'center', paddingHorizontal: 6 },
  caption: { alignItems: 'center', gap: 2 },
});
