import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import type { BirthDateParts, HeightFields } from '@/features/profile/logic/body-input';
import { SPACING } from '@/theme/tokens';
import type { UnitSystem } from '@/utils/units';

export function BirthDateField({ value, onChange, error }: { value: BirthDateParts; onChange: (v: BirthDateParts) => void; error: string | null }) {
  return (
    <View style={styles.group} accessibilityLabel="Date of birth">
      <View style={styles.labelRow}>
        <Text variant="supportingStrong" color="textSecondary">
          Date of birth
        </Text>
        <Text variant="meta" color="textTertiary">
          Optional
        </Text>
      </View>
      <View style={styles.row}>
        <TextField
          label="Day"
          value={value.day}
          onChangeText={(day) => onChange({ ...value, day: day.replace(/\D/g, '').slice(0, 2) })}
          keyboardType="number-pad"
          placeholder="DD"
          maxLength={2}
          containerStyle={styles.short}
          testID="dob-day"
        />
        <TextField
          label="Month"
          value={value.month}
          onChangeText={(month) => onChange({ ...value, month: month.replace(/\D/g, '').slice(0, 2) })}
          keyboardType="number-pad"
          placeholder="MM"
          maxLength={2}
          containerStyle={styles.short}
          testID="dob-month"
        />
        <TextField
          label="Year"
          value={value.year}
          onChangeText={(year) => onChange({ ...value, year: year.replace(/\D/g, '').slice(0, 4) })}
          keyboardType="number-pad"
          placeholder="YYYY"
          maxLength={4}
          containerStyle={styles.long}
          testID="dob-year"
        />
      </View>
      {error ? (
        <Text variant="supporting" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <Text variant="supporting" color="textTertiary">
          Used to estimate your energy needs. FORM is for people aged 13 and over.
        </Text>
      )}
    </View>
  );
}

export function HeightField({ system, value, onChange, error }: { system: UnitSystem; value: HeightFields; onChange: (v: HeightFields) => void; error: string | null }) {
  if (system === 'metric') {
    return (
      <TextField
        label="Height"
        optional
        value={value.cm}
        onChangeText={(cm) => onChange({ ...value, cm: cm.replace(/[^\d.,]/g, '').slice(0, 5) })}
        keyboardType="decimal-pad"
        suffix="cm"
        error={error}
        testID="height-cm"
      />
    );
  }
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <TextField
          label="Height (feet)"
          optional
          value={value.feet}
          onChangeText={(feet) => onChange({ ...value, feet: feet.replace(/\D/g, '').slice(0, 1) })}
          keyboardType="number-pad"
          suffix="ft"
          containerStyle={styles.half}
          testID="height-ft"
        />
        <TextField
          label="Inches"
          value={value.inches}
          onChangeText={(inches) => onChange({ ...value, inches: inches.replace(/[^\d.,]/g, '').slice(0, 4) })}
          keyboardType="decimal-pad"
          suffix="in"
          containerStyle={styles.half}
          testID="height-in"
        />
      </View>
      {error ? (
        <Text variant="supporting" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function WeightField({
  system,
  value,
  onChange,
  error,
  label = 'Current weight',
  helper,
}: {
  system: UnitSystem;
  value: string;
  onChange: (v: string) => void;
  error: string | null;
  label?: string;
  helper?: string;
}) {
  return (
    <TextField
      label={label}
      optional
      value={value}
      onChangeText={(v) => onChange(v.replace(/[^\d.,]/g, '').slice(0, 6))}
      keyboardType="decimal-pad"
      suffix={system === 'imperial' ? 'lb' : 'kg'}
      error={error}
      helper={helper}
      testID="weight"
    />
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.xs },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', gap: SPACING.sm },
  short: { flex: 1 },
  long: { flex: 1.4 },
  half: { flex: 1 },
});
