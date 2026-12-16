import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { SPACING } from '@/theme/tokens';

/** Shared frame for the email auth screens: back button, title, centred column on tablets. */
export function AuthScreen({ title, subtitle, children, testID }: { title: string; subtitle?: string; children: ReactNode; testID?: string }) {
  return (
    <Screen testID={testID}>
      <View style={styles.column}>
        <ScreenHeader title={title} subtitle={subtitle} back />
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { gap: SPACING.xl, maxWidth: 480, width: '100%', alignSelf: 'center' },
});
