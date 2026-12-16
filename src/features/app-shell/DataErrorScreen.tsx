import { DatabaseZap } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { useDialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/display';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

/** Shown when the on-device database cannot be opened or the profile cannot be loaded. */
export function DataErrorScreen({ error, onRetry, onReset, canReset }: { error: Error; onRetry: () => void; onReset: () => Promise<void>; canReset: boolean }) {
  const { colors } = useTheme();
  const dialog = useDialog();
  const [resetting, setResetting] = useState(false);
  const friendly = friendlyError(error, "We couldn't open your data on this device.");
  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <EmptyState icon={DatabaseZap} tone="danger" title="Something needs attention" message={friendly} />
      <View style={styles.actions}>
        <Button label="Try again" fullWidth onPress={onRetry} />
        {canReset ? (
          <Button
            label="Reset this device's copy"
            variant="ghost"
            fullWidth
            loading={resetting}
            onPress={async () => {
              const ok = await dialog.confirm({
                title: 'Reset local data?',
                message:
                  'This removes the copy of your data stored on this device and downloads it again from your account. Changes that have not synced yet will be lost.',
                confirmLabel: 'Reset and download',
                destructive: true,
              });
              if (!ok) return;
              setResetting(true);
              try {
                await onReset();
              } finally {
                setResetting(false);
              }
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: SPACING.screen },
  actions: { gap: SPACING.sm, maxWidth: 420, width: '100%', alignSelf: 'center' },
});
