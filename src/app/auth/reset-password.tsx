import { zodResolver } from '@hookform/resolvers/zod';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleAlert } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Platform, StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormTextField';
import { Button } from '@/components/ui/Button';
import { EmptyState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { useAuthStore } from '@/features/auth/AuthProvider';
import { toAuthFlowError } from '@/features/auth/errors';
import { NewPasswordSchema, PASSWORD_RULES, type NewPasswordInput } from '@/features/auth/schemas';
import { completeRedirect, setNewPassword } from '@/features/auth/service';
import { getSupabase } from '@/services/supabase/client';
import { SPACING } from '@/theme/tokens';

type Phase = 'verifying' | 'ready' | 'invalid';

/** Landing route for password-recovery links: verifies the link, then asks for a new password. */
export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string; error_code?: string }>();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('verifying');
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const form = useForm<NewPasswordInput>({ resolver: zodResolver(NewPasswordSchema), defaultValues: { password: '', confirm: '' } });

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const sb = getSupabase();
      if (!sb) return setPhase('invalid');
      if (params.error || params.error_code) return setPhase('invalid');
      if (Platform.OS !== 'web' && params.code) await completeRedirect({ code: params.code });
      const { data } = await sb.auth.getSession();
      setPhase(data.session ? 'ready' : 'invalid');
    })().catch(() => setPhase('invalid'));
  }, [params.code, params.error, params.error_code]);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await setNewPassword(values);
      useAuthStore.getState().setPasswordRecovery(false);
      toast.show('Your password was updated.', { tone: 'success' });
      router.replace('/');
    } catch (e) {
      setError(toAuthFlowError(e).message);
    }
  });

  return (
    <Screen>
      <View style={styles.column}>
        {phase === 'verifying' ? <LoadingState label="Checking your link" /> : null}
        {phase === 'invalid' ? (
          <>
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title="This link can't be used"
              message="Reset links expire after a short time, work once, and only on the device where you asked for them. Request a new one to continue."
            />
            <Button label="Request a new link" fullWidth onPress={() => router.replace('/forgot-password')} />
          </>
        ) : null}
        {phase === 'ready' ? (
          <>
            <ScreenHeader title="Choose a new password" subtitle={`At least ${PASSWORD_RULES.min} characters, with letters and numbers.`} />
            <FormTextField control={form.control} name="password" label="New password" secure autoComplete="new-password" textContentType="newPassword" testID="reset-password" />
            <FormTextField
              control={form.control}
              name="confirm"
              label="Confirm new password"
              secure
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void onSubmit()}
              testID="reset-confirm"
            />
            {error ? <InlineAlert message={error} /> : null}
            <Button label="Update password" fullWidth loading={form.formState.isSubmitting} onPress={() => void onSubmit()} testID="reset-submit" />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: SPACING.md, maxWidth: 480, width: '100%', alignSelf: 'center', paddingTop: SPACING.xl } });
