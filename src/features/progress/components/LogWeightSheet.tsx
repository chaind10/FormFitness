import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { NumberField } from '@/components/ui/NumberField';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useLogWeight, useMeasurements } from '@/features/progress/hooks';
import { measurementBounds } from '@/features/progress/logic/measurement-form';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { addDays, relativeDayLabel, relativeDayPhrase, type DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';
import { roundTo, weightFromKg, weightToKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

export interface LogWeightSheetProps {
  visible: boolean;
  onClose: () => void;
  today: DayKey;
  unitSystem: UnitSystem;
  /** Shown as the starting value, usually the latest weigh-in. */
  lastKg: number | null;
  /** Privacy: don't show earlier weights. */
  hideValues?: boolean;
}

export function LogWeightSheet({ visible, onClose, today, unitSystem, lastKg, hideValues = false }: LogWeightSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Log weight" subtitle="Weigh in at a similar time each day for the clearest trend." testID="log-weight-sheet">
      {visible ? <LogWeightForm today={today} unitSystem={unitSystem} lastKg={hideValues ? null : lastKg} hideValues={hideValues} onClose={onClose} /> : null}
    </Sheet>
  );
}

function LogWeightForm({ today, unitSystem, lastKg, hideValues, onClose }: Omit<LogWeightSheetProps, 'visible'>) {
  const days = [today, addDays(today, -1), addDays(today, -2), addDays(today, -3)];
  const [day, setDay] = useState<DayKey>(today);
  const recent = useMeasurements({ from: days[days.length - 1], to: today });
  const logWeight = useLogWeight();
  const toast = useToast();
  const { min, max, decimals } = measurementBounds(unitSystem).weight;
  const toDisplay = (kg: number) => roundTo(weightFromKg(kg, unitSystem), decimals);
  const existing = recent.data?.find((m) => m.dayKey === day && m.weightKg !== null) ?? null;
  const [value, setValue] = useState<number | null>(lastKg === null ? null : toDisplay(lastKg));
  const valid = value !== null && value >= min && value <= max;

  const save = async () => {
    if (!valid || value === null) return;
    try {
      await logWeight.mutateAsync({ day, kg: weightToKg(value, unitSystem) });
      haptics.success();
      onClose();
      toast.show(existing ? 'Weight updated.' : 'Weight logged.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your weight.'), { tone: 'error' });
    }
  };

  return (
    <View style={styles.body}>
      <ChipGroup
        accessibilityLabel="Day"
        options={days.map((d) => ({ value: d, label: relativeDayLabel(d, today) }))}
        value={day}
        onChange={(d) => {
          setDay(d);
          const found = recent.data?.find((m) => m.dayKey === d && m.weightKg !== null);
          if (found?.weightKg && !hideValues) setValue(toDisplay(found.weightKg));
        }}
        testID="weight-day"
      />
      <View style={styles.row}>
        <NumberField
          value={value}
          onChange={setValue}
          decimals={decimals}
          max={max}
          accessibilityLabel={`Weight in ${unitSystem === 'imperial' ? 'pounds' : 'kilograms'}`}
          invalid={value !== null && !valid}
          style={styles.input}
          testID="weight-input"
        />
        <Text variant="bodyStrong">{weightUnitLabel(unitSystem)}</Text>
      </View>
      {existing ? (
        <Text variant="supporting" color="textSecondary">
          This replaces the {hideValues ? 'weight' : formatShown(existing.weightKg!, unitSystem)} already logged for {relativeDayPhrase(day, today)}.
        </Text>
      ) : null}
      {value !== null && !valid ? (
        <Text variant="supporting" color="danger">
          Enter a weight between {min} and {max} {weightUnitLabel(unitSystem)}.
        </Text>
      ) : null}
      <Button label="Save" fullWidth onPress={() => void save()} disabled={!valid} loading={logWeight.isPending} testID="weight-save" />
    </View>
  );
}

function formatShown(kg: number, system: UnitSystem): string {
  return `${Math.round(weightFromKg(kg, system) * 10) / 10} ${weightUnitLabel(system)}`;
}

const styles = StyleSheet.create({
  body: { gap: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { flex: 1 },
});
