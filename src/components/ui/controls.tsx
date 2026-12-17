/** Small form controls: switch rows, steppers and linear progress meters. */
import { Minus, Plus } from 'lucide-react-native';
import { Platform, StyleSheet, Switch as RNSwitch, View, type StyleProp, type ViewStyle } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { clamp } from '@/utils/numbers';

export interface SwitchRowProps {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}

/** A full-width row that toggles a setting; the whole row is the touch target. */
export function SwitchRow({ label, description, value, onValueChange, disabled = false, testID }: SwitchRowProps) {
  const { colors } = useTheme();
  const toggle = () => {
    if (disabled) return;
    haptics.selection();
    onValueChange(!value);
  };
  return (
    <PressableScale
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      aria-checked={value}
      aria-disabled={disabled}
      disabled={disabled}
      pressedScale={1}
      onPress={toggle}
      style={[styles.switchRow, { opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={styles.switchText}>
        <Text variant="bodyStrong">{label}</Text>
        {description ? (
          <Text variant="supporting" color="textSecondary">
            {description}
          </Text>
        ) : null}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <RNSwitch
          value={value}
          disabled={disabled}
          trackColor={{ false: colors.borderStrong, true: colors.accentText }}
          thumbColor={Platform.OS === 'android' ? (value ? colors.accent : colors.surface) : undefined}
          ios_backgroundColor={colors.borderStrong}
        />
      </View>
    </PressableScale>
  );
}

export interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** −/+ control for small integers (sets, days per week, servings). Adjustable for screen readers. */
export function Stepper({ label, value, onChange, min, max, step = 1, format = String, testID, style }: StepperProps) {
  const change = (delta: number) => {
    const next = clamp(Math.round((value + delta) / step) * step, min, max);
    if (next !== value) onChange(next);
  };
  return (
    <View
      testID={testID}
      style={[styles.stepper, style]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => change(e.nativeEvent.actionName === 'increment' ? step : -step)}
    >
      <IconButton
        icon={Minus}
        variant="tonal"
        accessibilityLabel={`Decrease ${label}`}
        disabled={value <= min}
        onPress={() => change(-step)}
        testID={testID ? `${testID}-minus` : undefined}
      />
      <Text variant="cardTitle" tabular align="center" style={styles.stepperValue}>
        {format(value)}
      </Text>
      <IconButton
        icon={Plus}
        variant="tonal"
        accessibilityLabel={`Increase ${label}`}
        disabled={value >= max}
        onPress={() => change(step)}
        testID={testID ? `${testID}-plus` : undefined}
      />
    </View>
  );
}

export type MeterTone = 'accent' | 'hydration' | 'progress' | 'motivation';

export interface ProgressBarProps {
  /** 0..1; values above 1 render full. */
  ratio: number | null;
  tone?: MeterTone;
  accessibilityLabel: string;
  valueText?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function ProgressBar({ ratio, tone = 'accent', accessibilityLabel, valueText, height = 8, style }: ProgressBarProps) {
  const { colors } = useTheme();
  const { fill, track } = meterColors(tone, colors);
  const pct = ratio === null || !Number.isFinite(ratio) ? 0 : clamp(ratio, 0, 1);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100), text: valueText }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: track }, style]}
    >
      {pct > 0 ? <View style={{ width: `${pct * 100}%`, height, borderRadius: height / 2, backgroundColor: fill }} /> : null}
    </View>
  );
}

/** Fill and track colours for a series. Lime marks use the darker text variant on light surfaces. */
export function meterColors(tone: MeterTone, colors: ReturnType<typeof useTheme>['colors']): { fill: string; track: string; deep: string } {
  switch (tone) {
    case 'accent':
      return { fill: colors.accentText, track: colors.accentMuted, deep: colors.accentDeep };
    case 'hydration':
      return { fill: colors.hydration, track: colors.hydrationMuted, deep: colors.hydrationDeep };
    case 'progress':
      return { fill: colors.progress, track: colors.progressMuted, deep: colors.progressDeep };
    case 'motivation':
      return { fill: colors.motivation, track: colors.motivationMuted, deep: colors.motivationText };
  }
}

const styles = StyleSheet.create({
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  switchText: { flex: 1, gap: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  stepperValue: { minWidth: 56 },
  track: { overflow: 'hidden', width: '100%', borderRadius: RADII.sm },
});

