import { Check, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  disabled?: boolean;
  /** "checkbox" for multi-select groups, "radio" for single-select. */
  role?: 'checkbox' | 'radio' | 'button';
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function Chip({ label, selected = false, onPress, icon: Icon, disabled = false, role = 'checkbox', accessibilityHint, testID, style }: ChipProps) {
  const { colors, scheme } = useTheme();
  const fg = selected ? colors.onAccent : colors.text;
  return (
    <PressableScale
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={role === 'button' ? { disabled } : { checked: selected, disabled }}
      disabled={disabled}
      pressedOverlay={!selected}
      pressedScale={0.97}
      onPress={() => {
        haptics.selection();
        onPress?.();
      }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.accent : colors.surface,
          borderColor: selected ? (scheme === 'light' ? colors.accentBorder : colors.accent) : colors.borderStrong,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {selected && role !== 'button' && !Icon ? <Check size={16} color={fg} strokeWidth={2.5} /> : null}
      {Icon ? <Icon size={16} color={fg} strokeWidth={2.2} /> : null}
      <Text variant="supportingStrong" color={selected ? 'onAccent' : 'text'} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface ChipGroupBaseProps<T extends string> {
  options: readonly ChipOption<T>[];
  accessibilityLabel: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export type ChipGroupProps<T extends string> = ChipGroupBaseProps<T> &
  (
    | { multiple: true; value: readonly T[]; onChange: (value: T[]) => void; max?: number }
    | { multiple?: false; value: T | null; onChange: (value: T) => void; max?: never }
  );

/** A wrapping group of chips: single choice (radio) or multiple choice (checkbox). */
export function ChipGroup<T extends string>(props: ChipGroupProps<T>) {
  const { options, accessibilityLabel, disabled, style, testID } = props;
  return (
    <View
      testID={testID}
      accessibilityRole={props.multiple ? undefined : 'radiogroup'}
      accessibilityLabel={accessibilityLabel}
      style={[styles.group, style]}
    >
      {options.map((option) => {
        const selected = props.multiple ? props.value.includes(option.value) : props.value === option.value;
        const atLimit = props.multiple && props.max !== undefined && !selected && props.value.length >= props.max;
        return (
          <Chip
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            label={option.label}
            icon={option.icon}
            role={props.multiple ? 'checkbox' : 'radio'}
            selected={selected}
            disabled={disabled || atLimit}
            onPress={() => {
              if (props.multiple) {
                const next = selected ? props.value.filter((v) => v !== option.value) : [...props.value, option.value];
                props.onChange(next);
              } else {
                props.onChange(option.value);
              }
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: SIZES.touch,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxs + 2,
  },
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});
