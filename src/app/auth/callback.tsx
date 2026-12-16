import { router, useLocalSearchParams } from 'expo-router';
import { CircleAlert } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { EmptyState, LoadingState } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { authError, redirectError, toAuthFlowError } from '@/features/auth/errors';
import { completeRedirect } from '@/features/auth/service';
import { getSupabase } from '@/services/supabase/client';
import { SPACING } from '@/theme/tokens';

/**
 * Landing route for OAuth and email-confirmation redirects (form://auth/callback?code=…).
 * PKCE means a code only works on the device that started the flow, so a link opened elsewhere
 * cannot sign anyone in.
 */
export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{ code?: string; error?: string; error_code?: string }>();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const sb = getSupabase();
      if (!sb) throw authError('unavailable');
      const failure = redirectError({ error: params.error ?? null, error_code: params.error_code ?? null });
      if (failure) throw failure;
      if (Platform.OS === 'web') {
        // supabase-js exchanges the code itself on the web (detectSessionInUrl).
        const { data } = await sb.auth.getSession();
        if (!data.session) throw authError('link_expired');
      } else {
        const { data } = await sb.auth.getSession();
        if (!data.session || params.code) await completeRedirect({ code: params.code });
      }
      router.replace('/');
    })().catch((e: unknown) => {
      const flow = toAuthFlowError(e);
      setError(
        flow.kind === 'link_expired'
          ? 'This link has expired or was opened on a different device. If you were confirming your email, it may already be confirmed — try signing in.'
          : flow.message,
      );
    });
  }, [params.code, params.error, params.error_code]);

  return (
    <Screen>
      <View style={styles.column}>
        {error ? (
          <>
            <EmptyState icon={CircleAlert} tone="danger" title="We couldn't finish signing you in" message={error} />
            <Button label="Go to sign in" fullWidth onPress={() => router.replace('/sign-in')} />
          </>
        ) : (
          <LoadingState label="Signing you in" />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ column: { gap: SPACING.md, maxWidth: 480, width: '100%', alignSelf: 'center', paddingTop: SPACING.xxxl } });
