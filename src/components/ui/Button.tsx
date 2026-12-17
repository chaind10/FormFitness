import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Text, type TextColor } from '@/components/ui/Text';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SIZES, SPACING, type ThemeColors } from '@/theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'destructive' | 'ghost' | 'tonal';
/** Series colour of a tonal button: a soft fill with text in the same colour. */
export type ButtonTone = 'accent' | 'hydration' | 'progress' | 'motivation';
export type ButtonSize = 'regular' | 'compact';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  /** For `tonal` buttons (default accent). */
  tone?: ButtonTone;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Icon before the label. */
  icon?: LucideIcon;
  /** Icon after the label. */
  trailingIcon?: LucideIcon;
  /** Stretch to the width of the container (default for regular buttons in forms). */
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

interface VariantStyle {
  background: string;
  border: string | null;
  text: TextColor;
  icon: string;
}

const TONAL: Record<ButtonTone, { fill: keyof ThemeColors; text: TextColor }> = {
  accent: { fill: 'accentMuted', text: 'accentText' },
  hydration: { fill: 'hydrationMuted', text: 'hydrationText' },
  progress: { fill: 'progressMuted', text: 'progressText' },
  motivation: { fill: 'motivationMuted', text: 'motivationText' },
};

function variantStyle(variant: ButtonVariant, colors: ThemeColors, scheme: 'dark' | 'light', tone: ButtonTone): VariantStyle {
  switch (variant) {
    case 'tonal': {
      const t = TONAL[tone];
      return { background: colors[t.fill], border: null, text: t.text, icon: colors[t.text] };
    }
    case 'primary':
      return {
        background: colors.accent,
        border: scheme === 'light' ? colors.accentBorder : null,
        text: 'onAccent',
        icon: colors.onAccent,
      };
    case 'secondary':
      return { background: colors.elevated, border: null, text: 'text', icon: colors.text };
    case 'outline':
      return { background: 'transparent', border: colors.borderStrong, text: 'text', icon: colors.text };
    case 'destructive':
      return { background: colors.danger, border: null, text: 'onDanger', icon: colors.onDanger };
    case 'ghost':
      return { background: 'transparent', border: null, text: 'accentText', icon: colors.accentText };
  }
}

/**
 * The one button used across FORM. Heights follow the spec (52 regular / 44 compact) and grow
 * with dynamic type; compact buttons keep a minimum width so they never shrink to their label.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  tone = 'accent',
  size = 'regular',
  disabled = false,
  loading = false,
  icon: Icon,
  trailingIcon: TrailingIcon,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const { colors, scheme } = useTheme();
  const v = variantStyle(variant, colors, scheme, tone);
  const inactive = disabled || loading;
  const compact = size === 'compact';

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      aria-disabled={inactive}
      aria-busy={loading}
      disabled={inactive}
      hitSlop={compact ? 4 : undefined}
      pressedOverlay={variant !== 'ghost'}
      onPress={() => {
        if (variant === 'primary' || variant === 'destructive') haptics.selection();
        onPress?.();
      }}
      style={[
        styles.base,
        compact ? styles.compact : styles.regular,
        {
          backgroundColor: v.background,
          borderColor: v.border ?? 'transparent',
          borderWidth: v.border ? 1.5 : 0,
          opacity: disabled ? 0.45 : 1,
        },
        fullWidth ? styles.fullWidth : null,
        style,
      ]}
    >
      <View style={[styles.content, loading ? styles.hidden : null]}>
        {Icon ? <Icon size={SIZES.iconSm + 2} color={v.icon} strokeWidth={2.2} /> : null}
        <Text variant="label" color={v.text} numberOfLines={2} align="center" style={styles.label}>
          {label}
        </Text>
        {TrailingIcon ? <TrailingIcon size={SIZES.iconSm + 2} color={v.icon} strokeWidth={2.2} /> : null}
      </View>
      {loading ? (
        <View style={styles.spinner} pointerEvents="none">
          <ActivityIndicator color={v.icon} />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: RADII.button,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  regular: {
    minHeight: SIZES.buttonHeight,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.sm + 2,
  },
  compact: {
    minHeight: SIZES.buttonCompactHeight,
    minWidth: SIZES.buttonCompactMinWidth,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm - 2,
  },
  fullWidth: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs },
  label: { flexShrink: 1 },
  hidden: { opacity: 0 },
  spinner: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
