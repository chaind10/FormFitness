import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  Bell,
  CloudCog,
  FileText,
  LayoutDashboard,
  LogOut,
  Target,
  UserCog,
  UtensilsCrossed,
} from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { Badge, ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { useAuth, type AuthUser } from '@/features/auth/AuthProvider';
import { isMinorAge } from '@/features/goals/logic/targets';
import { useActiveTargets } from '@/features/goals/hooks';
import { AvatarEditor } from '@/features/profile/components/AvatarEditor';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useProfile } from '@/features/profile/hooks';
import { GOAL_LABELS, goalTag } from '@/features/profile/labels';
import { syncSummary } from '@/features/profile/logic/sync-summary';
import type { Profile } from '@/features/profile/types';
import { useProfileSetting } from '@/features/profile/useProfileSetting';
import { useSignOut } from '@/features/profile/useSignOut';
import { haptics } from '@/services/haptics';
import { useSyncStore } from '@/services/data/DataProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { ageOn, toDayKey } from '@/utils/dates';
import { formatNumber } from '@/utils/units';

const HEALTH_APP = Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : 'Apple Health or Health Connect';

export default function ProfileScreen() {
  const auth = useAuth();
  const profile = useProfile();
  const targets = useActiveTargets(toDayKey());
  const sync = useSyncStore();
  const dialog = useDialog();
  const { save, saving } = useProfileSetting();
  const { signOut, busy } = useSignOut();

  if (auth.status !== 'signed-in') return <LoadingState />;
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;

  const p = profile.data;
  const cloud = auth.mode === 'cloud';
  const name = p.displayName?.trim() || null;
  const t = targets.data;
  const targetsValue = !t
    ? 'Not set'
    : t.trackCalories && t.caloriesKcal !== null && !p.privacy.hideCalories
      ? `${formatNumber(t.caloriesKcal)} kcal`
      : t.trackMacros && t.proteinG !== null
        ? `${formatNumber(t.proteinG)} g protein`
        : 'Set';
  const version = Constants.expoConfig?.version ?? null;
  const account = cloud ? `${accountLabel(auth.user)} · ${syncLabel(syncSummary(sync))}` : 'Device-only · Your data stays on this device';

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const showDevices = () =>
    void dialog.alert({
      title: 'Connected devices',
      message: `Syncing with ${HEALTH_APP} isn’t available in this version, so nothing is shared with other apps. Log weight and workouts here, and export your data any time from Privacy & data.`,
    });

  return (
    <Screen testID="profile-screen">
      <TabHeader title="Your profile." subtitle="Account, goals and preferences." profileButton={false} onClose={close} closeLabel="Close profile" />

      <View style={styles.rows}>
        <Card style={styles.identity} testID="profile-identity">
          <AvatarEditor profile={p} userId={auth.user.id} name={name ?? auth.user.email} editable={cloud} size={56} />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={name ? `${name}, ${account}` : `Add your name. ${account}`}
            accessibilityHint="Opens your personal information"
            onPress={() => router.push('/profile/details')}
            pressedScale={1}
            style={styles.identityText}
            testID="profile-name"
          >
            <Text variant="cardTitle" numberOfLines={2} color={name ? 'text' : 'accentText'}>
              {name ?? 'Add your name'}
            </Text>
            <Text variant="supporting" color="textSecondary" numberOfLines={2}>
              {account}
            </Text>
          </PressableScale>
        </Card>
        {cloud && auth.user.email && !auth.user.emailVerified ? (
          <Badge label="Email not verified" tone="motivation" />
        ) : null}

        <ProfileRow title="Fitness goal" value={goalValue(p)} onPress={() => router.push('/profile/goal')} chevron={false} testID="profile-goal" />
        <ProfileRow title="Personal information" onPress={() => router.push('/profile/details')} testID="profile-details" />
        <ProfileRow
          title="Dietary preferences & injuries"
          onPress={() => router.push({ pathname: '/profile/details', params: { section: 'diet' } })}
          testID="profile-diet"
        />
        <ProfileRow title="Units & accessibility" onPress={() => router.push('/profile/preferences')} testID="profile-preferences" />
        <ProfileRow title="Connected devices" onPress={showDevices} testID="profile-devices" />
        <HideNumbersRow
          privacy={p.privacy}
          disabled={saving}
          onToggle={(hide) => {
            haptics.selection();
            void save({ privacy: { ...p.privacy, hideCalories: hide, hideWeight: hide } });
          }}
        />
        <ProfileRow title="Privacy & data" onPress={() => router.push('/profile/privacy')} testID="profile-privacy" />
      </View>

      <SettingsGroup title="More settings">
        <ListRow title="Targets" icon={Target} iconTone="accent" value={targetsValue} onPress={() => router.push('/profile/targets')} testID="profile-targets" />
        <ListRow title="Notifications" icon={Bell} onPress={() => router.push('/profile/notifications')} testID="profile-notifications" />
        <ListRow title="Today screen" subtitle="Choose and order your cards" icon={LayoutDashboard} onPress={() => router.push('/profile/dashboard')} testID="profile-dashboard" />
        <ListRow title="Meal names" icon={UtensilsCrossed} value={`${p.mealSlots.length}`} onPress={() => router.push('/profile/meals')} testID="profile-meals" />
        {cloud ? (
          <ListRow title="Account and sign-in" subtitle="Email, password and linked accounts" icon={UserCog} onPress={() => router.push('/profile/account')} testID="profile-account" />
        ) : null}
        {cloud ? <ListRow title="Sync" icon={CloudCog} value={syncSummary(sync)} onPress={() => router.push('/profile/sync')} testID="profile-sync" /> : null}
      </SettingsGroup>

      <SettingsGroup title="About">
        <ListRow title="Terms of Use" icon={FileText} onPress={() => router.push('/legal/terms')} />
        <ListRow title="Privacy Policy" icon={FileText} onPress={() => router.push('/legal/privacy')} />
      </SettingsGroup>

      <Button
        label={cloud ? 'Sign out' : 'Leave device-only mode'}
        variant="outline"
        icon={LogOut}
        fullWidth
        loading={busy}
        onPress={() => void signOut()}
        testID="sign-out"
      />
      {version ? (
        <Text variant="meta" color="textTertiary" align="center">
          FORM {version}
        </Text>
      ) : null}
    </Screen>
  );
}

/** "Google account", "Apple account", or the email for a password account. */
function accountLabel(user: AuthUser): string {
  if (user.providers.includes('google')) return 'Google account';
  if (user.providers.includes('apple')) return 'Apple account';
  return user.email ?? 'Email account';
}

function syncLabel(summary: string): string {
  return summary === 'Up to date' ? 'Synced' : summary;
}

/**
 * The goal as the designs show it ("Lean bulk"). Like on Today and Nutrition, that short tag gives way
 * to the plain goal name for people under 18 and when calorie or weight numbers are hidden.
 */
function goalValue(p: Profile): string {
  if (!p.primaryGoal) return 'Not chosen';
  const isMinor = isMinorAge(p.dateOfBirth ? ageOn(p.dateOfBirth, toDayKey()) : null);
  const tag = goalTag(p.primaryGoal, { isMinor, hideCalories: p.privacy.hideCalories, hideWeight: p.privacy.hideWeight });
  return tag ?? GOAL_LABELS[p.primaryGoal].title;
}

/** A settings row in its own rounded card, as in the designs. */
function ProfileRow({ title, value, onPress, chevron, testID }: { title: string; value?: string | null; onPress: () => void; chevron?: boolean; testID: string }) {
  return (
    <Card padded={false}>
      <ListRow title={title} value={value} onPress={onPress} chevron={chevron} testID={testID} />
    </Card>
  );
}

/**
 * One switch for both privacy settings, showing its state as text as in the designs ("Off"). Privacy
 * & data still sets them one at a time, so a mixed state reads "Calories only" or "Weight only".
 */
function HideNumbersRow({
  privacy,
  disabled,
  onToggle,
}: {
  privacy: Profile['privacy'];
  disabled: boolean;
  onToggle: (hide: boolean) => void;
}) {
  const both = privacy.hideCalories && privacy.hideWeight;
  const either = privacy.hideCalories || privacy.hideWeight;
  const value = both ? 'On' : privacy.hideCalories ? 'Calories only' : privacy.hideWeight ? 'Weight only' : 'Off';
  return (
    <Card padded={false}>
      <PressableScale
        accessibilityRole="switch"
        accessibilityLabel="Hide calories and weight"
        accessibilityHint={both ? 'Shows calorie and weight numbers again' : 'Hides calorie and weight numbers across the app'}
        aria-checked={both ? true : either ? 'mixed' : false}
        aria-disabled={disabled}
        disabled={disabled}
        onPress={() => onToggle(!both)}
        pressedOverlay
        pressedScale={1}
        style={styles.toggleRow}
        testID="profile-hide-numbers"
      >
        <Text variant="bodyStrong" style={styles.flex}>
          Hide calories and weight
        </Text>
        <Text variant="supporting" color={both ? 'accentText' : 'textSecondary'} weight={both ? 'semibold' : undefined}>
          {value}
        </Text>
      </PressableScale>
    </Card>
  );
}

const styles = StyleSheet.create({
  rows: { gap: SPACING.sm },
  identity: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  identityText: { flex: 1, gap: SPACING.xxs, minHeight: 44, justifyContent: 'center' },
  toggleRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.card,
    borderRadius: RADII.card,
  },
  flex: { flex: 1 },
});
