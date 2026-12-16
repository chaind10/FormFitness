import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormTextField';
import { Button } from '@/components/ui/Button';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { useToast } from '@/components/ui/Toast';
import { AuthScreen } from '@/features/auth/components/AuthScreen';
import { OrDivider } from '@/features/auth/components/OrDivider';
import { ProviderButtons } from '@/features/auth/components/ProviderButtons';
import { toAuthFlowError, type AuthFlowError } from '@/features/auth/errors';
import { SignInSchema, type SignInInput } from '@/features/auth/schemas';
import { resendVerification, signInWithEmail } from '@/features/auth/service';
import { useSocialSignIn } from '@/features/auth/useSocialSignIn';
import { SPACING } from '@/theme/tokens';

export default function SignInScreen() {
  const toast = useToast();
  const social = useSocialSignIn();
  const [error, setError] = useState<AuthFlowError | null>(null);
  const form = useForm<SignInInput>({ resolver: zodResolver(SignInSchema), defaultValues: { email: '', password: '' }, mode: 'onSubmit' });
  const submitting = form.formState.isSubmitting;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await signInWithEmail(values);
      // The navigator switches to the app as soon as the session is stored.
    } catch (e) {
      setError(toAuthFlowError(e));
    }
  });

  const resend = async () => {
    try {
      await resendVerification(form.getValues('email'));
      toast.show('Verification email sent. Check your inbox.', { tone: 'success' });
    } catch (e) {
      toast.show(toAuthFlowError(e).message, { tone: 'error' });
    }
  };

  return (
    <AuthScreen title="Welcome back" subtitle="Sign in to continue your progress." testID="sign-in-screen">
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
          returnKeyType="next"
          testID="sign-in-email"
        />
        <FormTextField
          control={form.control}
          name="password"
          label="Password"
          secure
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void onSubmit()}
          testID="sign-in-password"
        />
        <Button label="Forgot password?" variant="ghost" size="compact" onPress={() => router.push('/forgot-password')} style={styles.forgot} />
        {error ? (
          <InlineAlert
            message={error.message}
            actionLabel={error.kind === 'email_not_confirmed' ? 'Resend verification email' : undefined}
            onAction={error.kind === 'email_not_confirmed' ? () => void resend() : undefined}
            testID="sign-in-error"
          />
        ) : null}
        <Button label="Sign in" fullWidth loading={submitting} onPress={() => void onSubmit()} testID="sign-in-submit" />
      </View>
      <OrDivider />
      <ProviderButtons onPress={(p) => void social.start(p)} disabled={social.busy !== null || submitting} />
      <Button label="New to FORM? Create an account" variant="ghost" fullWidth onPress={() => router.replace('/sign-up')} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
  forgot: { alignSelf: 'flex-end', marginTop: -SPACING.xs, minWidth: 0, paddingHorizontal: SPACING.xs },
});
