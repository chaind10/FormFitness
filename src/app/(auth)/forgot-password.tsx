import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormTextField';
import { Button } from '@/components/ui/Button';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { AuthScreen } from '@/features/auth/components/AuthScreen';
import { toAuthFlowError } from '@/features/auth/errors';
import { ResetRequestSchema, type ResetRequestInput } from '@/features/auth/schemas';
import { requestPasswordReset } from '@/features/auth/service';
import { SPACING } from '@/theme/tokens';

export default function ForgotPasswordScreen() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ResetRequestInput>({ resolver: zodResolver(ResetRequestSchema), defaultValues: { email: '' } });

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setError(null);
    try {
      await requestPasswordReset(email);
      setSentTo(email.trim().toLowerCase());
    } catch (e) {
      setError(toAuthFlowError(e).message);
    }
  });

  return (
    <AuthScreen title="Reset your password" subtitle="We'll email you a secure link to choose a new password." testID="forgot-screen">
      {sentTo ? (
        <View style={styles.form}>
          <InlineAlert
            tone="success"
            title="Check your email"
            message={`If an account exists for ${sentTo}, a reset link is on its way. The link expires after a short time. Open it on this device.`}
          />
          <Button label="Back to sign in" fullWidth onPress={() => router.replace('/sign-in')} />
          <Button label="Send again" variant="ghost" fullWidth onPress={() => setSentTo(null)} />
        </View>
      ) : (
        <View style={styles.form}>
          <FormTextField
            control={form.control}
            name="email"
            label="Email"
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={() => void onSubmit()}
            testID="forgot-email"
          />
          {error ? <InlineAlert message={error} /> : null}
          <Button label="Send reset link" fullWidth loading={form.formState.isSubmitting} onPress={() => void onSubmit()} testID="forgot-submit" />
        </View>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({ form: { gap: SPACING.md } });
