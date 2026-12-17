import { router } from 'expo-router';
import { EyeOff } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
  /** Inside the ring: the amount with its unit ("124 g", "1.5 L"), and a word under it ("protein"). */
  displayValue: string;
  caption: string;
  /** Under the ring, after "of": the target as the designs show it ("2,700", "160 g"). */
  targetLabel: string | null;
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
  const waterText = imperial ? formatNumber(waterValue) : params.waterMl >= 1000 ? formatNumber(params.waterMl / 1000, 2) : formatNumber(params.waterMl);
  const waterDisplay = `${waterText} ${imperial ? 'fl oz' : params.waterMl >= 1000 ? 'L' : 'ml'}`;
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
      displayValue: params.hideCalories ? '' : formatNumber(params.caloriesKcal),
      caption: 'kcal',
      targetLabel: params.hideCalories || kcalTarget === null ? null : formatNumber(kcalTarget),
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
      displayValue: `${formatNumber(params.proteinG)} g`,
      caption: 'protein',
      targetLabel: proteinTarget === null ? null : `${formatNumber(proteinTarget)} g`,
    },
    {
      key: 'water',
      label: 'Water',
      tone: 'hydration',
      value: waterValue,
      target: waterTarget,
      hidden: false,
      unit: imperial ? 'fl oz' : 'ml',
      valueText: waterText,
      targetText: waterMlTarget === null ? null : formatVolume(waterMlTarget, params.unitSystem),
      displayValue: waterDisplay,
      caption: 'water',
      targetLabel: waterMlTarget === null ? null : formatVolume(waterMlTarget, params.unitSystem),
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

/**
 * "Daily targets": calories, protein and water for today, with quick actions under the rings.
 * Going over a target is shown as information only.
 */
export function NutritionRings({ rings, emptyDay, actions }: { rings: RingDatum[]; emptyDay: boolean; actions?: ReactNode }) {
  const { colors } = useTheme();
  const noTargets = rings.every((r) => r.target === null && !r.hidden);
  return (
    <Card style={styles.card} testID="today-targets">
      <Text variant="cardTitle">Daily targets</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Today's nutrition. ${rings.map(spokenValue).join('. ')}`}
        accessibilityHint="Opens your food diary"
        onPress={() => router.navigate('/nutrition')}
        style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
        testID="today-rings"
      >
        {rings.map((r) => (
          <View key={r.key} style={styles.item}>
            <ProgressRing
              value={r.hidden ? null : r.value}
              target={r.target}
              tone={r.tone}
              hidden={r.hidden}
              size={92}
              strokeWidth={8}
              accessibilityLabel={r.label}
              valueText={spokenValue(r)}
              testID={`ring-${r.key}`}
            >
              {r.hidden ? (
                <EyeOff size={20} color={colors.textSecondary} />
              ) : (
                <View style={styles.center}>
                  <Text variant="label" weight="bold" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2}>
                    {r.displayValue}
                  </Text>
                  <Text variant="meta" color="textSecondary" numberOfLines={1} maxFontSizeMultiplier={1.2}>
                    {r.caption}
                  </Text>
                </View>
              )}
            </ProgressRing>
            <Text variant="meta" color="textSecondary" align="center" numberOfLines={2}>
              {r.hidden ? 'Hidden' : r.targetLabel ? `of ${r.targetLabel}` : 'No target'}
            </Text>
          </View>
        ))}
      </Pressable>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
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
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xs, borderRadius: 12 },
  pressed: { opacity: 0.8 },
  item: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  center: { alignItems: 'center', paddingHorizontal: 4 },
  actions: { flexDirection: 'row', gap: SPACING.sm },
});
