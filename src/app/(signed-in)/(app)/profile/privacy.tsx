import { router } from 'expo-router';
import { Download, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { SwitchRow } from '@/components/ui/controls';
import { useDialog } from '@/components/ui/Dialog';
import { ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { leaveLocalMode } from '@/features/auth/AuthProvider';
import { exportAccountData } from '@/features/auth/service';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useProfile } from '@/features/profile/hooks';
import { useProfileSetting } from '@/features/profile/useProfileSetting';
import { useActiveWorkout } from '@/features/workouts/active/ActiveWorkoutProvider';
import { useData } from '@/services/data/DataProvider';
import { exportFileName, exportLocalData } from '@/services/data/local-export';
import { shareJsonFile } from '@/services/export-file';
import { syncReminders } from '@/services/notifications';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';

export default function PrivacyScreen() {
  const profile = useProfile();
  const { save } = useProfileSetting();
  const data = useData();
  const toast = useToast();
  const dialog = useDialog();
  const activeSession = useActiveWorkout((s) => s.session);
  const [exporting, setExporting] = useState(false);
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  const p = profile.data;
  const cloud = data.mode === 'cloud';

  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = cloud ? await exportAccountData() : await exportLocalData(data.db, data.userId);
      await shareJsonFile(exportFileName(), JSON.stringify(payload, null, 2));
    } catch (e) {
      toast.show(friendlyError(e, 'Could not prepare your export. Please try again.'), { tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const eraseDevice = async () => {
    if (activeSession) {
      await dialog.alert({ title: 'Finish your workout first', message: 'Finish or discard the workout in progress before erasing your data.' });
      return;
    }
    const ok = await dialog.confirm({
      title: 'Erase everything on this device?',
      message: 'All workouts, food logs, measurements and settings in device-only mode are deleted. This can’t be undone.',
      confirmLabel: 'Erase',
      destructive: true,
    });
    if (!ok) return;
    await syncReminders([]);
    data.wipeOnClose();
    leaveLocalMode();
  };

  return (
    <Screen testID="privacy-screen">
      <ScreenHeader title="Privacy and data" back />

      <View style={styles.group}>
        <Text variant="label" color="textSecondary" accessibilityRole="header">
          On screen
        </Text>
        <Card style={styles.card}>
          <SwitchRow
            label="Hide weight numbers"
            description="Charts show the shape of your trend without numbers."
            value={p.privacy.hideWeight}
            onValueChange={(hideWeight) => void save({ privacy: { ...p.privacy, hideWeight } })}
            testID="toggle-hide-weight"
          />
          <SwitchRow
            label="Hide calorie numbers"
            description="Protein and water stay visible."
            value={p.privacy.hideCalories}
            onValueChange={(hideCalories) => void save({ privacy: { ...p.privacy, hideCalories } })}
            testID="toggle-hide-calories"
          />
        </Card>
      </View>

      <SettingsGroup
        title="Your data"
        footer={
          cloud
            ? 'Your export includes your profile, workouts, food logs, measurements and settings, as a JSON file.'
            : 'Device-only data never leaves this device unless you export it.'
        }
      >
        <ListRow
          title={exporting ? 'Preparing your export…' : 'Export my data'}
          icon={Download}
          iconTone="hydration"
          onPress={exporting ? undefined : () => void exportData()}
          chevron={!exporting}
          testID="export-data"
        />
        {cloud ? (
          <ListRow title="Delete my account" icon={Trash2} destructive onPress={() => router.push('/profile/delete-account')} testID="delete-account" />
        ) : (
          <ListRow title="Erase data on this device" icon={Trash2} destructive onPress={() => void eraseDevice()} testID="erase-device" />
        )}
      </SettingsGroup>

      <Text variant="supporting" color="textTertiary">
        FORM doesn’t sell your data or use it for advertising. The Privacy Policy explains what’s stored and why.
      </Text>
      <ListRow title="Privacy Policy" onPress={() => router.push('/legal/privacy')} style={styles.policy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.xs },
  card: { gap: SPACING.md },
  policy: { paddingHorizontal: 0 },
});
