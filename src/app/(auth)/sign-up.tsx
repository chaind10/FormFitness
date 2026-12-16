import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormTextField';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/controls';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Text } from '@/components/ui/Text';
import { AuthScreen } from '@/features/auth/components/AuthScreen';
import { LegalLinks } from '@/features/auth/components/LegalLinks';
import { toAuthFlowError, type AuthFlowError } from '@/features/auth/errors';
import { passwordStrength, PASSWORD_RULES, SignUpSchema, type SignUpInput } from '@/features/auth/schemas';
import { signUpWithEmail } from '@/features/auth/service';
import { SPACING } from '@/theme/tokens';

export default function SignUpScreen() {
  const [error, setError] = useState<AuthFlowError | null>(null);
  const form = useForm<SignUpInput>({
    resolver: zodResolver(SignUpSchema),
    defaultValues: { displayName: '', email: '', password: '' },
    mode: 'onSubmit',
  });
  const password = useWatch({ control: form.control, name: 'password' }) ?? '';
  const strength = passwordStrength(password);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const { needsVerification } = await signUpWithEmail(values);
      if (needsVerification) router.replace({ pathname: '/check-email', params: { email: values.email.trim().toLowerCase() } });
    } catch (e) {
      setError(toAuthFlowError(e));
    }
  });

  return (
    <AuthScreen title="Create your account" subtitle="It takes less than a minute." testID="sign-up-screen">
      <View style={styles.form}>
        <FormTextField control={form.control} name="displayName" label="Your name" autoComplete="name" textContentType="name" returnKeyType="next" testID="sign-up-name" />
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
          testID="sign-up-email"
        />
        <View style={styles.passwordBlock}>
          <FormTextField
            control={form.control}
            name="password"
            label="Password"
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            helper={`At least ${PASSWORD_RULES.min} characters, with letters and numbers.`}
            returnKeyType="go"
            onSubmitEditing={() => void onSubmit()}
            testID="sign-up-password"
          />
          {password ? (
            <View style={styles.strength}>
              <ProgressBar ratio={strength.score / 3} tone={strength.score >= 2 ? 'accent' : 'motivation'} accessibilityLabel="Password strength" valueText={strength.label} height={6} style={styles.meter} />
              <Text variant="meta" color="textSecondary">
                {strength.label}
              </Text>
            </View>
          ) : null}
        </View>
        {error ? <InlineAlert message={error.message} testID="sign-up-error" /> : null}
        <Button label="Create account" fullWidth loading={form.formState.isSubmitting} onPress={() => void onSubmit()} testID="sign-up-submit" />
      </View>
      <LegalLinks />
      <Button label="Already have an account? Sign in" variant="ghost" fullWidth onPress={() => router.replace('/sign-in')} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
  passwordBlock: { gap: SPACING.xs },
  strength: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  meter: { flex: 1, width: 'auto' },
});
