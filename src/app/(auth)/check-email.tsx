import { router, useLocalSearchParams } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { toAuthFlowError } from '@/features/auth/errors';
import { EmailSchema } from '@/features/auth/schemas';
import { resendVerification } from '@/features/auth/service';
import { SPACING } from '@/theme/tokens';

const RESEND_COOLDOWN_S = 60;

export default function CheckEmailScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const parsed = EmailSchema.safeParse(params.email ?? '');
  const email = parsed.success ? parsed.data : null;
  const toast = useToast();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resend = async () => {
    if (!email) return;
    setSending(true);
    try {
      await resendVerification(email);
      toast.show('We sent another link.', { tone: 'success' });
      setCooldown(RESEND_COOLDOWN_S);
    } catch (e) {
      toast.show(toAuthFlowError(e).message, { tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen testID="check-email-screen">
      <View style={styles.column}>
        <EmptyState
          icon={MailCheck}
          title="Verify your email"
          message={
            email
              ? `We sent a verification link to ${email}. Open it on this device to finish creating your account.`
              : 'We sent you a verification link. Open it on this device to finish creating your account.'
          }
        />
        <Text variant="supporting" color="textSecondary" align="center">
          Can't find it? Check your spam folder. Links expire after 24 hours.
        </Text>
        {email ? (
          <Button
            label={cooldown > 0 ? `Resend email (${cooldown}s)` : 'Resend email'}
            variant="secondary"
            fullWidth
            disabled={cooldown > 0}
            loading={sending}
            onPress={() => void resend()}
          />
        ) : null}
        <Button label="Back to sign in" fullWidth onPress={() => router.replace('/sign-in')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: SPACING.md, maxWidth: 480, width: '100%', alignSelf: 'center', paddingTop: SPACING.xxl } });
