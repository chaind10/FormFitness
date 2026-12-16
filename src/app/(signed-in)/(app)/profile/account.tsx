import type { UserIdentity } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Link2, LogOut, Mail, MailCheck } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { useDialog } from '@/components/ui/Dialog';
import { Badge, ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { linkProvider, listIdentities, requestPasswordReset, resendVerification, unlinkProvider, type SocialProvider } from '@/features/auth/service';
import { ChangeEmailSheet, ChangePasswordSheet } from '@/features/profile/components/AccountSheets';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useSignOut } from '@/features/profile/useSignOut';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

const PROVIDERS: { key: SocialProvider; label: string }[] = [
  { key: 'google', label: 'Google' },
  { key: 'apple', label: 'Apple' },
];

export default function AccountScreen() {
  const auth = useAuth();
  if (auth.status !== 'signed-in') return <LoadingState />;
  if (auth.mode !== 'cloud' || !auth.user.email) {
    return (
      <Screen>
        <ScreenHeader title="Account and sign-in" back />
        <InlineAlert tone="info" message="Device-only mode has no account. Your data stays on this device." />
      </Screen>
    );
  }
  return <AccountDetails email={auth.user.email} verified={auth.user.emailVerified} />;
}

function AccountDetails({ email, verified }: { email: string; verified: boolean }) {
  const toast = useToast();
  const dialog = useDialog();
  const { signOut, busy: signingOut } = useSignOut();
  const identities = useQuery({ queryKey: ['auth', 'identities'], queryFn: listIdentities, staleTime: 30_000 });
  const [sheet, setSheet] = useState<'email' | 'password' | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const list = identities.data ?? [];
  const hasPassword = list.some((i) => i.provider === 'email');

  const run = async (key: string, task: () => Promise<void>, fallback: string) => {
    if (working) return;
    setWorking(key);
    try {
      await task();
    } catch (e) {
      // Closing the browser sheet isn't an error worth reporting.
      if ((e as { kind?: string }).kind !== 'cancelled') toast.show(friendlyError(e, fallback), { tone: 'error' });
    } finally {
      setWorking(null);
    }
  };

  const connect = (provider: SocialProvider, label: string) =>
    run(
      provider,
      async () => {
        await linkProvider(provider);
        await identities.refetch();
        haptics.success();
        toast.show(`${label} is connected.`, { tone: 'success' });
      },
      `Could not connect ${label}. Please try again.`,
    );

  const disconnect = async (identity: UserIdentity, label: string) => {
    const ok = await dialog.confirm({
      title: `Disconnect ${label}?`,
      message: `You won’t be able to sign in with ${label} anymore. You can connect it again later.`,
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!ok) return;
    await run(
      identity.provider,
      async () => {
        await unlinkProvider(identity);
        await identities.refetch();
        toast.show(`${label} was disconnected.`);
      },
      `Could not disconnect ${label}. Please try again.`,
    );
  };

  return (
    <Screen testID="account-screen">
      <ScreenHeader title="Account and sign-in" back />

      <SettingsGroup title="Email">
        <ListRow
          title={email}
          icon={verified ? MailCheck : Mail}
          iconTone={verified ? 'accent' : 'motivation'}
          right={verified ? null : <Badge label="Not verified" tone="motivation" />}
          testID="account-email"
        />
        {!verified ? (
          <ListRow
            title="Send the verification email again"
            onPress={() => void run('verify', async () => {
              await resendVerification(email);
              toast.show('Verification email sent.', { tone: 'success' });
            }, 'Could not send the email. Please try again.')}
            testID="resend-verification"
          />
        ) : null}
        <ListRow title="Change email" onPress={() => setSheet('email')} testID="change-email" />
      </SettingsGroup>

      <SettingsGroup title="Password" footer={hasPassword ? undefined : 'You sign in with a linked account. Setting a password lets you sign in with your email too.'}>
        {identities.isPending ? (
          <ListRow title="Checking…" icon={KeyRound} />
        ) : hasPassword ? (
          <ListRow title="Change password" icon={KeyRound} onPress={() => setSheet('password')} testID="change-password" />
        ) : (
          <ListRow
            title="Set a password"
            subtitle="We’ll email you a secure link."
            icon={KeyRound}
            onPress={() => void run('set-password', async () => {
              await requestPasswordReset(email);
              toast.show('Check your email for a link to set your password.', { tone: 'success' });
            }, 'Could not send the email. Please try again.')}
            testID="set-password"
          />
        )}
      </SettingsGroup>

      <SettingsGroup title="Linked accounts" footer="Keep at least one way to sign in.">
        {identities.isError ? (
          <ErrorState message="Your linked accounts could not be loaded." onRetry={() => void identities.refetch()} />
        ) : (
          PROVIDERS.map((p) => {
            const identity = list.find((i) => i.provider === p.key);
            return (
              <ListRow
                key={p.key}
                title={p.label}
                subtitle={identity ? 'Connected' : 'Not connected'}
                icon={Link2}
                iconTone={identity ? 'accent' : 'neutral'}
                right={
                  identity ? (
                    <Button
                      label="Disconnect"
                      variant="ghost"
                      size="compact"
                      disabled={list.length < 2 || working !== null}
                      loading={working === p.key}
                      onPress={() => void disconnect(identity, p.label)}
                      accessibilityHint={list.length < 2 ? 'Add another way to sign in first' : undefined}
                      testID={`disconnect-${p.key}`}
                    />
                  ) : (
                    <Button
                      label="Connect"
                      variant="secondary"
                      size="compact"
                      disabled={identities.isPending || working !== null}
                      loading={working === p.key}
                      onPress={() => void connect(p.key, p.label)}
                      testID={`connect-${p.key}`}
                    />
                  )
                }
              />
            );
          })
        )}
      </SettingsGroup>

      <View style={styles.signOut}>
        <Button
          label="Sign out of all devices"
          variant="outline"
          icon={LogOut}
          fullWidth
          loading={signingOut}
          onPress={() => void signOut({ everywhere: true })}
          testID="sign-out-everywhere"
        />
        <Text variant="supporting" color="textTertiary" align="center">
          Use this if you lost a device or signed in somewhere you don’t trust.
        </Text>
      </View>

      <ChangeEmailSheet visible={sheet === 'email'} onClose={() => setSheet(null)} currentEmail={email} />
      <ChangePasswordSheet visible={sheet === 'password'} onClose={() => setSheet(null)} email={email} />
    </Screen>
  );
}

const styles = StyleSheet.create({ signOut: { gap: SPACING.xs } });
