import { ChevronRight, Droplets, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/controls';
import { Divider } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { NumberField } from '@/components/ui/NumberField';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useAddWater, useRemoveWater } from '@/features/nutrition/hooks';
import type { WaterLog } from '@/features/nutrition/types';
import { quickWaterAmounts, useQuickWater } from '@/features/nutrition/useQuickWater';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { SIZES, SPACING } from '@/theme/tokens';
import type { DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';
import { flOzToMl, formatNumber, formatVolume, mlToFlOz, type UnitSystem } from '@/utils/units';

export interface WaterCardProps {
  day: DayKey;
  logs: readonly WaterLog[];
  targetMl: number | null;
  unitSystem: UnitSystem;
  testID?: string;
}

function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/**
 * "1.5 / 2.5 L" as in the designs: the total in the target's unit, so the pair stays short. Just the
 * total without a target.
 */
export function waterProgressText(totalMl: number, targetMl: number | null, unitSystem: UnitSystem): string {
  if (!targetMl || !Number.isFinite(targetMl) || targetMl <= 0) return formatVolume(totalMl, unitSystem);
  if (unitSystem === 'imperial') return `${formatNumber(mlToFlOz(totalMl), 0)} / ${formatNumber(mlToFlOz(targetMl), 0)} fl oz`;
  if (targetMl >= 1000) return `${formatNumber(totalMl / 1000, 2)} / ${formatNumber(targetMl / 1000, 2)} L`;
  return `${formatNumber(totalMl, 0)} / ${formatNumber(targetMl, 0)} ml`;
}

/**
 * Water for the day as one row, as in the designs: the total and a one-tap glass. The row opens
 * the other amounts and the day's drinks.
 */
export function WaterCard({ day, logs, targetMl, unitSystem, testID }: WaterCardProps) {
  const { colors } = useTheme();
  const quick = useQuickWater(day, unitSystem);
  const add = useAddWater();
  const remove = useRemoveWater();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState<number | null>(null);
  const total = logs.reduce((t, l) => t + l.amountMl, 0);
  const imperial = unitSystem === 'imperial';
  const amounts = quickWaterAmounts(unitSystem);
  const glass = amounts[0]!;
  const customMl = custom === null ? null : Math.round(imperial ? flOzToMl(custom) : custom);
  const customValid = customMl !== null && customMl >= 1 && customMl <= 5000;
  const progress = waterProgressText(total, targetMl, unitSystem);

  const addCustom = async () => {
    if (!customValid || customMl === null) return;
    try {
      const log = await add.mutateAsync({ day, amountMl: customMl });
      haptics.success();
      setCustom(null);
      toast.show(`Added ${formatVolume(customMl, unitSystem)} of water.`, {
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () => void remove.mutateAsync(log.id).catch(() => toast.show('Could not undo.', { tone: 'error' })),
      });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not add water.'), { tone: 'error' });
    }
  };

  const removeLog = async (log: WaterLog) => {
    try {
      await remove.mutateAsync(log.id);
      toast.show(`Removed ${formatVolume(log.amountMl, unitSystem)}.`, {
        actionLabel: 'Undo',
        onAction: () => void add.mutateAsync({ day, amountMl: log.amountMl }).catch(() => toast.show('Could not undo.', { tone: 'error' })),
      });
    } catch {
      toast.show('Could not remove this drink.', { tone: 'error' });
    }
  };

  return (
    <Card tone="hydration" style={styles.card} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Water: ${progress}${logs.length ? `, ${logs.length} ${logs.length === 1 ? 'drink' : 'drinks'}` : ''}`}
        accessibilityHint="Shows other amounts and the drinks you logged"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.label, pressed && styles.pressed]}
        testID="water-open"
      >
        <Droplets size={20} color={colors.hydrationText} strokeWidth={2.2} />
        <Text variant="bodyStrong" color="hydrationText" tabular style={styles.shrink} numberOfLines={1} adjustsFontSizeToFit testID="water-total">
          Water · {progress}
        </Text>
        <ChevronRight size={16} color={colors.hydrationText} strokeWidth={2.4} />
      </Pressable>
      <Button
        label={`+ ${formatVolume(glass, unitSystem)}`}
        variant="tonal"
        tone="hydration"
        size="compact"
        onPress={() => void quick.log(glass)}
        disabled={quick.pending}
        accessibilityLabel={`Add ${formatVolume(glass, unitSystem)} of water`}
        style={styles.quick}
        testID="water-quick"
      />

      <Sheet visible={open} onClose={() => setOpen(false)} title="Water" subtitle={targetMl ? `${progress} today` : `${progress} so far`} testID="water-sheet">
        {targetMl ? (
          <ProgressBar ratio={total / targetMl} tone="hydration" accessibilityLabel="Water" valueText={`${formatVolume(total, unitSystem)} of ${formatVolume(targetMl, unitSystem)}`} />
        ) : null}
        <View style={styles.amounts}>
          {amounts.map((ml) => (
            <Button
              key={ml}
              label={`+${formatVolume(ml, unitSystem)}`}
              variant="secondary"
              size="compact"
              onPress={() => void quick.log(ml)}
              disabled={quick.pending}
              accessibilityLabel={`Add ${formatVolume(ml, unitSystem)} of water`}
              style={styles.amount}
              testID={`water-add-${ml}`}
            />
          ))}
        </View>
        <View style={styles.customRow}>
          <NumberField
            value={custom}
            onChange={setCustom}
            decimals={imperial ? 1 : 0}
            max={imperial ? 169 : 5000}
            accessibilityLabel={`Other amount in ${imperial ? 'fluid ounces' : 'millilitres'}`}
            placeholder={imperial ? 'Other amount, fl oz' : 'Other amount, ml'}
            style={styles.flex}
            testID="water-custom-input"
          />
          <Button label="Add" variant="primary" size="compact" onPress={() => void addCustom()} disabled={!customValid} loading={add.isPending} testID="water-custom-add" />
        </View>
        <Text variant="meta" color="textTertiary">
          Up to {imperial ? '169 fl oz' : '5,000 ml'} at a time.
        </Text>
        {logs.length > 0 ? (
          <View>
            <Text variant="supportingStrong" color="textSecondary" accessibilityRole="header" style={styles.listTitle}>
              Logged
            </Text>
            {logs.map((log, i) => (
              <View key={log.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.logRow}>
                  <Text variant="body" style={styles.flex}>
                    {formatVolume(log.amountMl, unitSystem)}
                  </Text>
                  <Text variant="supporting" color="textSecondary">
                    {timeOf(log.loggedAt)}
                  </Text>
                  <IconButton
                    icon={Trash2}
                    accessibilityLabel={`Remove ${formatVolume(log.amountMl, unitSystem)} logged at ${timeOf(log.loggedAt)}`}
                    onPress={() => void removeLog(log)}
                    testID={`water-remove-${i}`}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  label: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: SIZES.touch },
  pressed: { opacity: 0.6 },
  shrink: { flexShrink: 1 },
  quick: { minWidth: 96 },
  flex: { flex: 1 },
  amounts: { flexDirection: 'row', gap: SPACING.xs },
  // Three equal buttons share the row; a label that doesn't fit wraps onto a second line.
  amount: { flex: 1, minWidth: 0, paddingHorizontal: SPACING.xs },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  listTitle: { marginBottom: SPACING.xxs },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48 },
});
