/** Unit-aware inputs built on NumberField. Values are always stored in kg, seconds and metres. */
import { StyleSheet, View } from 'react-native';

import { NumberField } from '@/components/ui/NumberField';
import { Text } from '@/components/ui/Text';
import { SET_LIMITS } from '@/features/workouts/schemas';
import { SPACING } from '@/theme/tokens';
import { METERS_PER_MILE, roundTo, weightFromKg, weightToKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

const WEIGHT_DECIMALS: Record<UnitSystem, number> = { metric: 2, imperial: 1 };

export function weightDisplay(kg: number | null, system: UnitSystem): number | null {
  return kg === null ? null : roundTo(weightFromKg(kg, system), WEIGHT_DECIMALS[system]);
}

export function weightFromDisplay(value: number | null, system: UnitSystem): number | null {
  return value === null ? null : roundTo(weightToKg(value, system), 3);
}

export interface WeightInputProps {
  kg: number | null;
  onChange: (kg: number | null) => void;
  system: UnitSystem;
  accessibilityLabel: string;
  placeholderKg?: number | null;
  muted?: boolean;
  testID?: string;
}

export function WeightInput({ kg, onChange, system, accessibilityLabel, placeholderKg = null, muted, testID }: WeightInputProps) {
  const decimals = WEIGHT_DECIMALS[system];
  const placeholder = placeholderKg !== null ? String(weightDisplay(placeholderKg, system)) : weightUnitLabel(system);
  return (
    <NumberField
      value={weightDisplay(kg, system)}
      onChange={(v) => onChange(weightFromDisplay(v, system))}
      decimals={decimals}
      max={roundTo(weightFromKg(SET_LIMITS.maxWeightKg, system), decimals)}
      accessibilityLabel={`${accessibilityLabel} in ${system === 'metric' ? 'kilograms' : 'pounds'}`}
      placeholder={placeholder}
      muted={muted}
      style={styles.flex}
      testID={testID}
    />
  );
}

export interface DurationInputProps {
  seconds: number | null;
  onChange: (seconds: number | null) => void;
  accessibilityLabel: string;
  placeholderSeconds?: number | null;
  muted?: boolean;
  testID?: string;
}

/** Minutes and seconds side by side; works with every phone keyboard (no ":" needed). */
export function DurationInput({ seconds, onChange, accessibilityLabel, placeholderSeconds = null, muted, testID }: DurationInputProps) {
  const minutes = seconds === null ? null : Math.floor(seconds / 60);
  const secs = seconds === null ? null : seconds % 60;
  const maxMinutes = Math.floor(SET_LIMITS.maxDurationSeconds / 60) - 1;
  const set = (m: number | null, s: number | null) => {
    if (m === null && s === null) onChange(null);
    else onChange(Math.min(SET_LIMITS.maxDurationSeconds, (m ?? 0) * 60 + (s ?? 0)));
  };
  return (
    <View style={styles.pair}>
      <NumberField
        value={minutes}
        onChange={(m) => set(m, secs)}
        max={maxMinutes}
        accessibilityLabel={`${accessibilityLabel}, minutes`}
        placeholder={placeholderSeconds !== null ? String(Math.floor(placeholderSeconds / 60)) : 'min'}
        muted={muted}
        style={styles.flex}
        testID={testID ? `${testID}-min` : undefined}
      />
      <Text variant="bodyStrong" color="textTertiary" accessibilityElementsHidden importantForAccessibility="no">
        :
      </Text>
      <NumberField
        value={secs}
        onChange={(s) => set(minutes, s)}
        max={59}
        accessibilityLabel={`${accessibilityLabel}, seconds`}
        placeholder={placeholderSeconds !== null ? String(placeholderSeconds % 60).padStart(2, '0') : 'sec'}
        muted={muted}
        style={styles.flex}
        testID={testID ? `${testID}-sec` : undefined}
      />
    </View>
  );
}

export interface DistanceInputProps {
  meters: number | null;
  onChange: (meters: number | null) => void;
  system: UnitSystem;
  accessibilityLabel: string;
  placeholderMeters?: number | null;
  muted?: boolean;
  testID?: string;
}

export function distanceDisplay(meters: number | null, system: UnitSystem): number | null {
  if (meters === null) return null;
  return roundTo(system === 'metric' ? meters / 1000 : meters / METERS_PER_MILE, 2);
}

export function DistanceInput({ meters, onChange, system, accessibilityLabel, placeholderMeters = null, muted, testID }: DistanceInputProps) {
  const factor = system === 'metric' ? 1000 : METERS_PER_MILE;
  return (
    <NumberField
      value={distanceDisplay(meters, system)}
      onChange={(v) => onChange(v === null ? null : Math.round(v * factor))}
      decimals={2}
      max={roundTo(SET_LIMITS.maxDistanceM / factor, 0)}
      accessibilityLabel={`${accessibilityLabel} in ${system === 'metric' ? 'kilometres' : 'miles'}`}
      placeholder={placeholderMeters !== null ? String(distanceDisplay(placeholderMeters, system)) : system === 'metric' ? 'km' : 'mi'}
      muted={muted}
      style={styles.flex}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pair: { flex: 1.6, flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
});
