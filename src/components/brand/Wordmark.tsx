import { StyleSheet, Text as RNText, type StyleProp, type TextStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { FONTS } from '@/theme/tokens';

/**
 * The lowercase "form." wordmark, set in Inter Bold. Lime on dark, the darker lime on light so it
 * keeps 4.5:1 contrast. Screen readers hear the product name, "FORM".
 */
export function Wordmark({ size = 26, style }: { size?: number; style?: StyleProp<TextStyle> }) {
  const { colors, scheme } = useTheme();
  return (
    <RNText
      accessibilityLabel="FORM"
      maxFontSizeMultiplier={1.2}
      style={[
        styles.mark,
        { fontSize: size, lineHeight: Math.round(size * 1.2), letterSpacing: -size * 0.04, color: scheme === 'dark' ? colors.accent : colors.accentText },
        style,
      ]}
    >
      form.
    </RNText>
  );
}

const styles = StyleSheet.create({ mark: { fontFamily: FONTS.bold } });
