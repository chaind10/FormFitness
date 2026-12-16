import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { useDialog } from '@/components/ui/Dialog';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { toAuthFlowError } from '@/features/auth/errors';
import { deleteAccount, listIdentities, reauthenticate, signOut, type SocialProvider } from '@/features/auth/service';
import { useActiveWorkout } from '@/features/workouts/active/ActiveWorkoutProvider';
import { useData } from '@/services/data/DataProvider';
import { syncReminders } from '@/services/notifications';
import { SPACING } from '@/theme/tokens';

const CONFIRM_WORD = 'DELETE';
const WHAT_IS_DELETED = [
  'Your profile, goals and targets',
  'Every workout, routine and personal record',
  'Food logs, custom foods, recipes and water',
  'Body measurements and your profile photo',
];

export default function DeleteAccountScreen() {
  const auth = useAuth();
  const identities = useQuery({ queryKey: ['auth', 'identities'], queryFn: listIdentities, staleTime: 30_000 });
  if (auth.status !== 'signed-in') return <LoadingState />;
  if (auth.mode !== 'cloud' || !auth.user.email) {
    return (
      <Screen>
        <ScreenHeader title="Delete account" back />
        <InlineAlert tone="info" message="Device-only mode has no account. Use “Erase data on this device” instead." />
      </Screen>
    );
  }
  if (identities.isError) return <ErrorState message="We couldn't check how you sign in." onRetry={() => void identities.refetch()} />;
  if (identities.isPending) return <LoadingState />;
  const providers = identities.data.map((i) => i.provider);
  const social = (['google', 'apple'] as const).find((p) => providers.includes(p)) ?? null;
  return <DeleteForm email={auth.user.email} hasPassword={providers.includes('email')} social={social} />;
}

function DeleteForm({ email, hasPassword, social }: { email: string; hasPassword: boolean; social: SocialProvider | null }) {
  const data = useData();
  const toast = useToast();
  const dialog = useDialog();
  const activeSession = useActiveWorkout((s) => s.session);
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [verifiedWithProvider, setVerifiedWithProvider] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const usePassword = hasPassword || !social;
  const identityReady = usePassword ? password.length > 0 : verifiedWithProvider;
  const canDelete = identityReady && confirmText.trim().toUpperCase() === CONFIRM_WORD && !busy;
  const providerLabel = social === 'apple' ? 'Apple' : 'Google';

  const confirmWithProvider = async () => {
    if (!social) return;
    setError(null);
    setBusy(true);
    try {
      await reauthenticate({ kind: 'provider', provider: social });
      setVerifiedWithProvider(true);
    } catch (e) {
      const flow = toAuthFlowError(e);
      if (flow.kind !== 'cancelled') setError(flow.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!canDelete) return;
    if (activeSession) {
      await dialog.alert({ title: 'Finish your workout first', message: 'Finish or discard the workout in progress before deleting your account.' });
      return;
    }
    setError(null);
    setBusy(true);
    let cancelWipe: (() => void) | null = null;
    try {
      if (usePassword) await reauthenticate({ kind: 'password', email, password });
      cancelWipe = data.wipeOnClose();
      await deleteAccount();
      await syncReminders([]);
      await signOut('local');
      toast.show('Your account and all its data were deleted.', { tone: 'success' });
    } catch (e) {
      cancelWipe?.();
      const flow = toAuthFlowError(e);
      setError(flow.kind === 'reauthentication_required' ? 'For your security, confirm it’s you again, then try once more.' : flow.message);
      if (flow.kind === 'reauthentication_required') setVerifiedWithProvider(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="delete-account-screen"
      footer={
        <Button
          label="Delete my account"
          variant="destructive"
          fullWidth
          disabled={!canDelete}
          loading={busy}
          onPress={() => void remove()}
          testID="confirm-delete-account"
        />
      }
    >
      <ScreenHeader title="Delete account" back />
      <InlineAlert tone="danger" title="This can’t be undone" message="Deleting your account permanently removes everything below from FORM’s servers and this device." />
      <View style={styles.list}>
        {WHAT_IS_DELETED.map((line) => (
          <Text key={line} variant="body" color="textSecondary">
            {`• ${line}`}
          </Text>
        ))}
      </View>
      <Button label="Export my data first" variant="ghost" onPress={() => router.back()} style={styles.exportLink} />

      <View style={styles.section}>
        <Text variant="section">Confirm it’s you</Text>
        {usePassword ? (
          <TextField
            label="Password"
            secure
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (error) setError(null);
            }}
            autoComplete="current-password"
            textContentType="password"
            testID="delete-password"
          />
        ) : verifiedWithProvider ? (
          <InlineAlert tone="success" message={`Confirmed with ${providerLabel}.`} />
        ) : (
          <Button label={`Confirm with ${providerLabel}`} variant="secondary" icon={ShieldCheck} fullWidth loading={busy} onPress={() => void confirmWithProvider()} testID="delete-reauth" />
        )}
      </View>

      <View style={styles.section}>
        <TextField
          label={`Type ${CONFIRM_WORD} to confirm`}
          value={confirmText}
          onChangeText={setConfirmText}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={20}
          testID="delete-confirm-text"
        />
      </View>

      {error ? <InlineAlert tone="danger" message={error} testID="delete-error" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.xxs },
  section: { gap: SPACING.sm },
  exportLink: { alignSelf: 'flex-start', marginLeft: -SPACING.sm },
});
