import type { ErrorBoundaryProps } from 'expo-router';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { ErrorState } from '@/components/ui/display';
import { useOptionalTheme } from '@/theme/ThemeProvider';
import { COLORS } from '@/theme/tokens';

/**
 * Catches rendering errors in a route so one broken screen never takes down the app. Details are
 * not shown to the person (they may contain internal information).
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const theme = useOptionalTheme();
  if (!theme) {
    // The failure happened above the theme provider: render without any app context.
    const c = COLORS.dark;
    return (
      <View style={[styles.root, styles.center, { backgroundColor: c.background }]}>
        <RNText style={[styles.title, { color: c.text }]}>FORM hit a problem</RNText>
        <RNText style={[styles.body, { color: c.textSecondary }]}>Your data is safe on this device. Please try again.</RNText>
        <Pressable accessibilityRole="button" onPress={() => void retry()} style={[styles.button, { backgroundColor: c.accent }]}>
          <RNText style={[styles.buttonLabel, { color: c.onAccent }]}>Try again</RNText>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <ErrorState title="This screen hit a problem" message="Your data is safe. Try again, or go back and continue." onRetry={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center' },
  center: { alignItems: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 15, textAlign: 'center', maxWidth: 320 },
  button: { minHeight: 52, minWidth: 160, paddingHorizontal: 24, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
});
