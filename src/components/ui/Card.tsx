import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, type ThemeColors } from '@/theme/tokens';

/** Series colours a card can be tinted with. */
export type CardTone = 'accent' | 'hydration' | 'progress' | 'motivation';

const TINTS: Record<CardTone, keyof ThemeColors> = {
  accent: 'accentSurface',
  hydration: 'hydrationSurface',
  progress: 'progressSurface',
  motivation: 'motivationSurface',
};

export interface CardProps {
  children: ReactNode;
  variant?: 'surface' | 'elevated' | 'outline';
  /** Tints the card with a series colour (overrides the variant's fill). */
  tone?: CardTone;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  padded?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = 'surface',
  tone,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  padded = true,
  testID,
  style,
}: CardProps) {
  const { colors, scheme } = useTheme();
  const containerStyle: StyleProp<ViewStyle> = [
    styles.base,
    padded ? styles.padded : null,
    tone
      ? { backgroundColor: colors[TINTS[tone]] }
      : {
          backgroundColor: variant === 'elevated' ? colors.elevated : variant === 'outline' ? 'transparent' : colors.surface,
          borderColor: colors.border,
          borderWidth: variant === 'outline' || (scheme === 'light' && variant === 'surface') ? StyleSheet.hairlineWidth * 2 : 0,
        },
    style,
  ];

  if (onPress || onLongPress) {
    return (
      <PressableScale
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        onPress={onPress}
        onLongPress={onLongPress}
        pressedOverlay
        pressedScale={0.99}
        style={containerStyle}
      >
        {children}
      </PressableScale>
    );
  }
  return (
    <View testID={testID} style={containerStyle} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: RADII.card },
  padded: { padding: SPACING.card },
});
