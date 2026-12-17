import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Text } from '@/components/ui/Text';
import { continueLocally, isLocalBackend } from '@/features/auth/AuthProvider';
import { LegalLinks } from '@/features/auth/components/LegalLinks';
import { ProviderButtons } from '@/features/auth/components/ProviderButtons';
import { WelcomeHero } from '@/features/auth/components/WelcomeHero';
import { useSocialSignIn } from '@/features/auth/useSocialSignIn';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

export default function WelcomeScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const social = useSocialSignIn();
  const local = isLocalBackend();
  const heroHeight = Math.max(240, Math.min(height * 0.46, 460));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SPACING.lg }]}
      bounces={false}
      testID="welcome-screen"
    >
      <WelcomeHero height={heroHeight + insets.top} topInset={insets.top} />
      <View style={styles.body}>
        <View style={styles.copy}>
          <Text variant="display" accessibilityRole="header">
            {'Your stronger\n'}
            <Text variant="display" color="accentText">
              self starts here.
            </Text>
          </Text>
          <Text variant="body" color="textSecondary">
            Train, fuel and grow at your own pace. Every small step counts.
          </Text>
        </View>

        {local ? (
          <View style={styles.actions}>
            <InlineAlert
              tone="info"
              title="Development build"
              message="No server is configured, so everything stays on this device. Sign-in options appear once FORM is connected to its backend."
            />
            <Button label="Continue on this device" fullWidth onPress={continueLocally} testID="continue-local" />
          </View>
        ) : (
          <View style={styles.actions}>
            <ProviderButtons onPress={(p) => void social.start(p)} disabled={social.busy !== null} />
            <Button label="Continue with email" fullWidth onPress={() => router.push('/sign-up')} disabled={social.busy !== null} testID="continue-email" />
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Already have an account? Sign in"
              onPress={() => router.push('/sign-in')}
              style={styles.signIn}
              testID="go-sign-in"
            >
              <Text variant="supportingStrong" align="center">
                Already have an account?{'  '}
                <Text variant="supportingStrong" color="accentText">
                  Sign in
                </Text>
              </Text>
            </Pressable>
          </View>
        )}
        <LegalLinks />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  body: { paddingHorizontal: SPACING.screen, gap: SPACING.xl, marginTop: -SPACING.xxl, maxWidth: 560, width: '100%', alignSelf: 'center' },
  copy: { gap: SPACING.sm },
  actions: { gap: SPACING.sm },
  signIn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
