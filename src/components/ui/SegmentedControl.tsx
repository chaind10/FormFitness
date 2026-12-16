import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING } from '@/theme/tokens';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  accessibilityLabel?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function SegmentedControl<T extends string>({ options, value, onChange, accessibilityLabel, testID, style }: SegmentedControlProps<T>) {
  const { colors, scheme } = useTheme();
  const selectedBg = scheme === 'dark' ? colors.border : colors.surface;
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.container, { backgroundColor: colors.elevated }, style]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="tab"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ selected }}
            pressedScale={1}
            onPress={() => {
              if (!selected) {
                haptics.selection();
                onChange(option.value);
              }
            }}
            style={[styles.segment, selected ? [styles.selected, { backgroundColor: selectedBg }] : null]}
          >
            <Text variant="supportingStrong" color={selected ? 'text' : 'textSecondary'} numberOfLines={1} align="center">
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', borderRadius: RADII.md, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    minHeight: SIZES.touch,
    borderRadius: RADII.md - 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xs,
  },
  selected: { boxShadow: '0px 1px 4px rgba(0, 0, 0, 0.12)' },
});
