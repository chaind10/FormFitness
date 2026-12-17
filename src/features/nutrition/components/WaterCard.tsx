import { Droplets, History, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
import { SPACING } from '@/theme/tokens';
import type { DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';
import { flOzToMl, formatVolume, type UnitSystem } from '@/utils/units';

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

export function WaterCard({ day, logs, targetMl, unitSystem, testID }: WaterCardProps) {
  const { colors } = useTheme();
  const quick = useQuickWater(day, unitSystem);
  const add = useAddWater();
  const remove = useRemoveWater();
  const toast = useToast();
  const [customOpen, setCustomOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [custom, setCustom] = useState<number | null>(null);
  const total = logs.reduce((t, l) => t + l.amountMl, 0);
  const imperial = unitSystem === 'imperial';
  const customMl = custom === null ? null : Math.round(imperial ? flOzToMl(custom) : custom);
  const customValid = customMl !== null && customMl >= 1 && customMl <= 5000;

  const addCustom = async () => {
    if (!customValid || customMl === null) return;
    try {
      const log = await add.mutateAsync({ day, amountMl: customMl });
      haptics.success();
      setCustomOpen(false);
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
    <Card style={styles.card} testID={testID}>
      <View style={styles.head}>
        <Droplets size={20} color={colors.hydrationText} />
        <Text variant="cardTitle" style={styles.flex}>
          Water
        </Text>
        <Text variant="bodyStrong" tabular testID="water-total">
          {formatVolume(total, unitSystem)}
          {targetMl ? (
            <Text variant="supporting" color="textSecondary">
              {` / ${formatVolume(targetMl, unitSystem)}`}
            </Text>
          ) : null}
        </Text>
      </View>
      {targetMl ? (
        <ProgressBar ratio={total / targetMl} tone="hydration" accessibilityLabel="Water" valueText={`${formatVolume(total, unitSystem)} of ${formatVolume(targetMl, unitSystem)}`} />
      ) : null}
      <View style={styles.actions}>
        {quickWaterAmounts(unitSystem).map((ml) => (
          <Button
            key={ml}
            label={`+${formatVolume(ml, unitSystem)}`}
            variant="secondary"
            size="compact"
            onPress={() => void quick.log(ml)}
            disabled={quick.pending}
            accessibilityLabel={`Add ${formatVolume(ml, unitSystem)} of water`}
            style={styles.quick}
            testID={`water-add-${ml}`}
          />
        ))}
      </View>
      <View style={styles.footer}>
        {logs.length > 0 ? (
          <Button
            label={`${logs.length} ${logs.length === 1 ? 'drink' : 'drinks'} logged`}
            icon={History}
            variant="ghost"
            size="compact"
            onPress={() => setHistoryOpen(true)}
            style={styles.link}
            testID="water-history"
          />
        ) : null}
        <Button
          label="Other amount"
          icon={Plus}
          variant="ghost"
          size="compact"
          onPress={() => setCustomOpen(true)}
          accessibilityLabel="Add another amount of water"
          style={styles.link}
          testID="water-custom"
        />
      </View>

      <Sheet
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Add water"
        footer={<Button label="Add" fullWidth onPress={() => void addCustom()} disabled={!customValid} loading={add.isPending} testID="water-custom-add" />}
      >
        <View style={styles.customRow}>
          <NumberField
            value={custom}
            onChange={setCustom}
            decimals={imperial ? 1 : 0}
            max={imperial ? 169 : 5000}
            accessibilityLabel={`Amount in ${imperial ? 'fluid ounces' : 'millilitres'}`}
            placeholder={imperial ? '8' : '250'}
            style={styles.flex}
            testID="water-custom-input"
          />
          <Text variant="bodyStrong">{imperial ? 'fl oz' : 'ml'}</Text>
        </View>
        <Text variant="meta" color="textTertiary">
          Up to {imperial ? '169 fl oz' : '5,000 ml'} at a time.
        </Text>
      </Sheet>

      <Sheet visible={historyOpen} onClose={() => setHistoryOpen(false)} title="Water today" subtitle={`${formatVolume(total, unitSystem)} in total`}>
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
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: SPACING.xs },
  // Three equal buttons share the row; a label that doesn't fit wraps onto a second line.
  quick: { flex: 1, minWidth: 0, paddingHorizontal: SPACING.xs },
  // Ghost buttons: the negative margin lines their icons up with the card's content edge.
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: -SPACING.xs, marginHorizontal: -SPACING.xs },
  link: { minWidth: 0, paddingHorizontal: SPACING.xs },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48 },
});
