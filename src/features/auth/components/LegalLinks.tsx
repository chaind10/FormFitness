import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Text } from '@/components/ui/Text';

/** "By continuing you agree…" with links to the Terms and Privacy pages. */
export function LegalLinks() {
  return (
    <Text variant="supporting" color="textTertiary" align="center" style={styles.text}>
      By continuing, you agree to our{' '}
      <Text variant="supportingStrong" color="textSecondary" accessibilityRole="link" onPress={() => router.push('/legal/terms')} suppressHighlighting>
        Terms
      </Text>{' '}
      and{' '}
      <Text variant="supportingStrong" color="textSecondary" accessibilityRole="link" onPress={() => router.push('/legal/privacy')} suppressHighlighting>
        Privacy Policy
      </Text>
      .
    </Text>
  );
}

const styles = StyleSheet.create({ text: { paddingHorizontal: 8 } });
