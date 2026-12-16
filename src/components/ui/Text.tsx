import { StyleSheet, Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useColors } from '@/theme/ThemeProvider';
import { FONTS, TYPOGRAPHY, textStyleFor, type FontWeightName, type ThemeColors, type TypographyVariant } from '@/theme/tokens';

/** Colour tokens that are safe for text on the app's surfaces. */
export type TextColor =
  | 'text'
  | 'textSecondary'
  | 'textTertiary'
  | 'accentText'
  | 'hydrationText'
  | 'progressText'
  | 'motivationText'
  | 'danger'
  | 'onAccent'
  | 'onDanger';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  color?: TextColor;
  weight?: FontWeightName;
  align?: TextStyle['textAlign'];
  /** Tabular figures so changing numbers do not jitter. */
  tabular?: boolean;
}

const HEADER_VARIANTS: ReadonlySet<TypographyVariant> = new Set(['display', 'title', 'section']);

export function Text({
  variant = 'body',
  color = 'text',
  weight,
  align,
  tabular,
  style,
  maxFontSizeMultiplier,
  accessibilityRole,
  ...rest
}: TextProps) {
  const colors: ThemeColors = useColors();
  return (
    <RNText
      accessibilityRole={accessibilityRole ?? (HEADER_VARIANTS.has(variant) ? 'header' : undefined)}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? TYPOGRAPHY[variant].maxScale}
      style={[
        textStyleFor(variant),
        { color: colors[color] },
        weight ? { fontFamily: FONTS[weight] } : null,
        align ? { textAlign: align } : null,
        tabular ? styles.tabular : null,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
