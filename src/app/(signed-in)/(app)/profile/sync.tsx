import { useQuery } from '@tanstack/react-query';
import { CloudCheck, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { ListRow, toneStyle } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useNow } from '@/hooks/useNow';
import { describeSyncState, TABLE_LABELS } from '@/features/profile/logic/sync-summary';
import { useData, useSyncStore } from '@/services/data/DataProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export default function SyncScreen() {
  const data = useData();
  const sync = useSyncStore();
  const toast = useToast();
  const dialog = useDialog();
  const { colors } = useTheme();
  const [working, setWorking] = useState(false);
  // "Last synced 5 minutes ago" stays current while the screen is open.
  const now = useNow(30_000);
  const engine = data.engine;
  // Re-read whenever the counts change, so the list matches the badge.
  const parked = useQuery({
    queryKey: ['sync', 'rejected', sync.rejected, sync.lastSyncedAt],
    queryFn: () => engine?.rejectedChanges() ?? Promise.resolve([]),
    enabled: engine !== null,
  });

  if (!engine) {
    return (
      <Screen>
        <ScreenHeader title="Sync" back />
        <InlineAlert tone="info" message="Device-only mode doesn’t sync. Your data stays on this device." />
      </Screen>
    );
  }

  const state = describeSyncState(sync, now);
  const t = toneStyle(state.tone, colors);
  const Icon = state.tone === 'danger' || state.tone === 'motivation' ? TriangleAlert : state.tone === 'neutral' ? CloudOff : CloudCheck;
  const items = parked.data ?? [];

  const runNow = async () => {
    setWorking(true);
    try {
      await data.syncNow();
    } finally {
      setWorking(false);
    }
  };

  const retry = async () => {
    setWorking(true);
    try {
      await engine.retryRejected();
      await data.syncNow();
      toast.show('Trying those changes again.');
    } catch {
      toast.show('Could not retry right now. Please try again.', { tone: 'error' });
    } finally {
      setWorking(false);
    }
  };

  const discard = async () => {
    const ok = await dialog.confirm({
      title: 'Discard these changes?',
      message: 'They’re removed from this device, and your account’s saved version is downloaded again. This can’t be undone.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (!ok) return;
    setWorking(true);
    try {
      await engine.discardRejected();
      await data.syncNow();
      data.changed([]);
      toast.show('Changes discarded. Your data is being refreshed.');
    } catch {
      toast.show('Could not discard those changes. Please try again.', { tone: 'error' });
    } finally {
      setWorking(false);
    }
  };

  return (
    <Screen testID="sync-screen">
      <ScreenHeader title="Sync" subtitle="Your data is saved on this device first, then backed up to your account." back />

      <View accessible accessibilityLabel={`${state.title}. ${state.detail}`} accessibilityLiveRegion="polite" testID="sync-status">
        <Card style={styles.status}>
          <View style={[styles.icon, { backgroundColor: t.background }]}>
            <Icon size={22} color={t.icon} />
          </View>
          <View style={styles.flex}>
            <Text variant="cardTitle">{state.title}</Text>
            <Text variant="supporting" color="textSecondary">
              {state.detail}
            </Text>
          </View>
        </Card>
      </View>

      <Button
        label="Sync now"
        icon={RefreshCw}
        variant="secondary"
        fullWidth
        loading={working || sync.status === 'syncing'}
        onPress={() => void runNow()}
        testID="sync-now"
      />

      {items.length > 0 ? (
        <SettingsGroup
          title="Changes that couldn’t be saved"
          footer="Your account refused these changes, usually because they were edited on another device or no longer pass a check. Try again, or discard them to use your account’s version."
          testID="sync-rejected"
        >
          {items.slice(0, 20).map((item) => (
            <ListRow key={`${item.table}:${item.rowId}`} title={TABLE_LABELS[item.table] ?? 'Item'} subtitle="Not saved to your account" />
          ))}
        </SettingsGroup>
      ) : null}
      {items.length > 20 ? (
        <Text variant="supporting" color="textTertiary">
          And {items.length - 20} more.
        </Text>
      ) : null}
      {items.length > 0 ? (
        <View style={styles.actions}>
          <Button label="Try again" variant="secondary" disabled={working} onPress={() => void retry()} style={styles.flex} testID="sync-retry" />
          <Button label="Discard" variant="destructive" disabled={working} onPress={() => void discard()} style={styles.flex} testID="sync-discard" />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  icon: { width: 44, height: 44, borderRadius: RADII.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', gap: SPACING.sm },
});
