import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { NumberField } from '@/components/ui/NumberField';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { useRemoveMeasurement, useSaveMeasurement } from '@/features/progress/hooks';
import {
  formFromMeasurement,
  measurementBounds,
  measurementFormChanged,
  measurementFromForm,
  type FieldBounds,
  type MeasurementFormErrors,
  type MeasurementFormValues,
} from '@/features/progress/logic/measurement-form';
import { MEASUREMENT_LIMITS, type BodyMeasurement } from '@/features/progress/types';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { addDays, compareDayKeys, diffInDays, formatDayInHistory, relativeDayLabel, type DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';
import type { UnitSystem } from '@/utils/units';

/** How far back measurements can be entered (about ten years). */
export const MEASUREMENT_HISTORY_DAYS = 3660;

export interface MeasurementSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The record to edit; null adds a new one. */
  measurement: BodyMeasurement | null;
  /** Existing records by day, so choosing a day that already has one edits it instead of silently replacing it. */
  byDay: ReadonlyMap<DayKey, BodyMeasurement>;
  today: DayKey;
  unitSystem: UnitSystem;
  hideWeight: boolean;
}

export function MeasurementSheet({ visible, onClose, measurement, ...rest }: MeasurementSheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title={measurement ? 'Edit measurements' : 'Add measurements'} scroll testID="measurement-sheet">
      {visible ? <MeasurementForm key={measurement?.id ?? 'new'} measurement={measurement} onClose={onClose} {...rest} /> : null}
    </Sheet>
  );
}

function MeasurementForm({ measurement, byDay, today, unitSystem, hideWeight, onClose }: Omit<MeasurementSheetProps, 'visible'>) {
  const toast = useToast();
  const saveMeasurement = useSaveMeasurement();
  const removeMeasurement = useRemoveMeasurement();
  const bounds = measurementBounds(unitSystem);
  const startDay = measurement?.dayKey ?? today;
  const startBase = measurement ?? byDay.get(startDay) ?? null;
  const [day, setDay] = useState<DayKey>(startDay);
  const [base, setBase] = useState<BodyMeasurement | null>(startBase);
  const [initial, setInitial] = useState<MeasurementFormValues>(() => formFromMeasurement(startBase, unitSystem, hideWeight));
  const [values, setValues] = useState<MeasurementFormValues>(initial);
  const [errors, setErrors] = useState<MeasurementFormErrors>({});
  const minDay = addDays(today, -MEASUREMENT_HISTORY_DAYS);
  const busy = saveMeasurement.isPending || removeMeasurement.isPending;

  const set = <K extends keyof MeasurementFormValues>(key: K, value: MeasurementFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key as keyof MeasurementFormErrors] || errors.form) setErrors({});
  };

  const changeDay = (next: DayKey) => {
    if (compareDayKeys(next, today) > 0 || compareDayKeys(next, minDay) < 0) return;
    haptics.selection();
    const found = byDay.get(next) ?? null;
    setDay(next);
    setErrors({});
    if (found) {
      const prefilled = formFromMeasurement(found, unitSystem, hideWeight);
      setBase(found);
      setInitial(prefilled);
      setValues(prefilled);
    } else if (base) {
      // Leaving a day that was prefilled: start blank so its values aren't copied to another day.
      const blank = formFromMeasurement(null, unitSystem, hideWeight);
      setBase(null);
      setInitial(blank);
      setValues(blank);
    }
  };

  const save = async () => {
    const result = measurementFromForm({ day, values, initial, base, system: unitSystem, hideWeight });
    if (!result.ok) {
      haptics.warning();
      setErrors(result.errors);
      return;
    }
    try {
      await saveMeasurement.mutateAsync(result.input);
      haptics.success();
      onClose();
      toast.show(base ? 'Measurements updated.' : 'Measurements saved.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save your measurements.'), { tone: 'error' });
    }
  };

  const remove = async () => {
    if (!base) return;
    const removed = base;
    try {
      await removeMeasurement.mutateAsync(removed.id);
      haptics.success();
      onClose();
      toast.show('Measurements deleted.', {
        actionLabel: 'Undo',
        onAction: () => {
          saveMeasurement
            .mutateAsync({ dayKey: removed.dayKey, weightKg: removed.weightKg, bodyFatPct: removed.bodyFatPct, waistCm: removed.waistCm, notes: removed.notes })
            .catch((e: unknown) => toast.show(friendlyError(e, 'Could not restore those measurements.'), { tone: 'error' }));
        },
      });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not delete these measurements.'), { tone: 'error' });
    }
  };

  const changed = measurementFormChanged(values, initial);
  const dayLabel = diffInDays(today, day) >= -1 ? relativeDayLabel(day, today) : formatDayInHistory(day, today);
  const hiddenWeightKept = hideWeight && base?.weightKg !== null && base?.weightKg !== undefined;

  return (
    <View style={styles.body}>
      {measurement ? (
        <Text variant="bodyStrong" accessibilityRole="header">
          {dayLabel}
        </Text>
      ) : (
        <View style={styles.dayRow}>
          <IconButton
            icon={ChevronLeft}
            accessibilityLabel="Previous day"
            onPress={() => changeDay(addDays(day, -1))}
            disabled={compareDayKeys(day, minDay) <= 0}
            testID="measurement-prev-day"
          />
          <Text variant="bodyStrong" align="center" style={styles.dayLabel} accessibilityLiveRegion="polite" testID="measurement-day">
            {dayLabel}
          </Text>
          <IconButton
            icon={ChevronRight}
            accessibilityLabel="Next day"
            onPress={() => changeDay(addDays(day, 1))}
            disabled={compareDayKeys(day, today) >= 0}
            testID="measurement-next-day"
          />
        </View>
      )}

      {!measurement && base ? (
        <InlineAlert tone="info" message="You already have measurements for this day. Saving updates them." testID="measurement-existing" />
      ) : null}

      <MeasureField
        label="Weight"
        spokenUnit={unitSystem === 'imperial' ? 'pounds' : 'kilograms'}
        bounds={bounds.weight}
        value={values.weight}
        onChange={(v) => set('weight', v)}
        error={errors.weight}
        placeholder={hiddenWeightKept ? 'Hidden' : undefined}
        helper={hiddenWeightKept ? 'Your saved weight stays as it is unless you enter a new one.' : undefined}
        testID="measurement-weight"
      />
      <MeasureField
        label="Body fat"
        spokenUnit="percent"
        bounds={bounds.bodyFat}
        value={values.bodyFat}
        onChange={(v) => set('bodyFat', v)}
        error={errors.bodyFat}
        optional
        testID="measurement-bodyfat"
      />
      <MeasureField
        label="Waist"
        spokenUnit={unitSystem === 'imperial' ? 'inches' : 'centimetres'}
        bounds={bounds.waist}
        value={values.waist}
        onChange={(v) => set('waist', v)}
        error={errors.waist}
        helper="Measure at the navel, relaxed, after breathing out."
        optional
        testID="measurement-waist"
      />
      <TextField
        label="Notes"
        optional
        value={values.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        maxLength={MEASUREMENT_LIMITS.notes}
        error={errors.notes}
        placeholder="Anything that helps explain the numbers"
        testID="measurement-notes"
      />

      {errors.form ? <InlineAlert tone="danger" message={errors.form} testID="measurement-form-error" /> : null}

      <Button
        label={base ? 'Save changes' : 'Save'}
        fullWidth
        onPress={() => void save()}
        loading={saveMeasurement.isPending}
        disabled={busy || (Boolean(base) && !changed)}
        testID="measurement-save"
      />
      {base ? (
        <Button label="Delete measurements" variant="ghost" fullWidth onPress={() => void remove()} disabled={busy} testID="measurement-delete" />
      ) : null}
    </View>
  );
}

function MeasureField({
  label,
  spokenUnit,
  bounds,
  value,
  onChange,
  error,
  helper,
  placeholder,
  optional = false,
  testID,
}: {
  label: string;
  spokenUnit: string;
  bounds: FieldBounds;
  value: number | null;
  onChange: (value: number | null) => void;
  error?: string;
  helper?: string;
  placeholder?: string;
  optional?: boolean;
  testID: string;
}) {
  return (
    <View style={styles.field}>
      <Text variant="label" color="textSecondary">
        {label}
        {optional ? ' (optional)' : ''}
      </Text>
      <View style={styles.inputRow}>
        <NumberField
          value={value}
          onChange={onChange}
          decimals={bounds.decimals}
          max={bounds.max}
          placeholder={placeholder}
          invalid={Boolean(error)}
          accessibilityLabel={`${label} in ${spokenUnit}`}
          style={styles.input}
          testID={testID}
        />
        <Text variant="bodyStrong" style={styles.unit}>
          {bounds.unit}
        </Text>
      </View>
      {error ? (
        <Text variant="supporting" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : helper ? (
        <Text variant="supporting" color="textSecondary">
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.md },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  dayLabel: { flex: 1 },
  field: { gap: SPACING.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { flex: 1 },
  unit: { minWidth: 28 },
});
