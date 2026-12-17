import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES } from '@/theme/tokens';

export type IconButtonVariant = 'plain' | 'tonal' | 'filled' | 'outline';

export interface IconButtonProps {
  icon: LucideIcon;
  /** Required: icon-only controls must have a spoken name. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  variant?: IconButtonVariant;
  /** Visual size; the touch target is never smaller than 44×44. */
  size?: number;
  iconSize?: number;
  color?: string;
  disabled?: boolean;
  selected?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon: Icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  onLongPress,
  variant = 'plain',
  size = SIZES.touch,
  iconSize = SIZES.icon,
  color,
  disabled = false,
  selected,
  testID,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();
  const background =
    variant === 'filled' ? colors.accent : variant === 'tonal' ? colors.elevated : 'transparent';
  const iconColor = color ?? (variant === 'filled' ? colors.onAccent : colors.text);
  const visual = Math.max(size, 32);
  const slop = Math.max(0, (SIZES.touch - visual) / 2);

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      aria-disabled={disabled}
      aria-selected={selected}
      disabled={disabled}
      hitSlop={slop}
      pressedScale={0.94}
      pressedOverlay
      onPress={() => {
        haptics.selection();
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={[
        styles.base,
        {
          width: visual,
          height: visual,
          backgroundColor: background,
          borderColor: variant === 'outline' ? colors.borderStrong : 'transparent',
          borderWidth: variant === 'outline' ? 1.5 : 0,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      <View pointerEvents="none">
        <Icon size={iconSize} color={iconColor} strokeWidth={2} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
});
