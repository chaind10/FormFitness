import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  Bell,
  CloudCog,
  FileText,
  Flag,
  LayoutDashboard,
  LogOut,
  Settings2,
  Shield,
  Target,
  User,
  UserCog,
  UtensilsCrossed,
} from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Badge, ErrorState, ListRow, LoadingState } from '@/components/ui/display';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/AuthProvider';
import { useActiveTargets } from '@/features/goals/hooks';
import { AvatarEditor } from '@/features/profile/components/AvatarEditor';
import { SettingsGroup } from '@/features/profile/components/SettingsGroup';
import { useProfile } from '@/features/profile/hooks';
import { GOAL_LABELS } from '@/features/profile/labels';
import { syncSummary } from '@/features/profile/logic/sync-summary';
import { useSignOut } from '@/features/profile/useSignOut';
import { useSyncStore } from '@/services/data/DataProvider';
import { SPACING } from '@/theme/tokens';
import { toDayKey } from '@/utils/dates';
import { formatNumber } from '@/utils/units';

export default function ProfileScreen() {
  const auth = useAuth();
  const profile = useProfile();
  const targets = useActiveTargets(toDayKey());
  const sync = useSyncStore();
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

  return (
    <Screen testID="profile-screen">
      <ScreenHeader title="Profile" back />

      <View style={styles.identity}>
        <AvatarEditor profile={p} userId={auth.user.id} name={name ?? auth.user.email} editable={cloud} />
        <View style={styles.identityText}>
          <Text variant="title" numberOfLines={2}>
            {name ?? 'Welcome'}
          </Text>
          {cloud ? (
            <Text variant="supporting" color="textSecondary" numberOfLines={1}>
              {auth.user.email ?? 'Signed in'}
            </Text>
          ) : (
            <Text variant="supporting" color="textSecondary">
              Device-only mode: your data stays on this device.
            </Text>
          )}
          {cloud && auth.user.email && !auth.user.emailVerified ? <Badge label="Email not verified" tone="motivation" /> : null}
          {!name ? (
            <Button label="Add your name" variant="ghost" size="compact" onPress={() => router.push('/profile/details')} style={styles.addName} />
          ) : null}
        </View>
      </View>

      <SettingsGroup title="Your plan">
        <ListRow
          title="Goal"
          icon={Flag}
          iconTone="accent"
          value={p.primaryGoal ? GOAL_LABELS[p.primaryGoal].title : 'Not chosen'}
          onPress={() => router.push('/profile/goal')}
          testID="profile-goal"
        />
        <ListRow title="Targets" icon={Target} iconTone="accent" value={targetsValue} onPress={() => router.push('/profile/targets')} testID="profile-targets" />
        <ListRow title="About you" subtitle="Body, activity, equipment and food" icon={User} iconTone="accent" onPress={() => router.push('/profile/details')} testID="profile-details" />
      </SettingsGroup>

      <SettingsGroup title="App">
        <ListRow title="Preferences" subtitle="Units, theme, week start and workouts" icon={Settings2} onPress={() => router.push('/profile/preferences')} testID="profile-preferences" />
        <ListRow title="Notifications" icon={Bell} onPress={() => router.push('/profile/notifications')} testID="profile-notifications" />
        <ListRow title="Today screen" subtitle="Choose and order your cards" icon={LayoutDashboard} onPress={() => router.push('/profile/dashboard')} testID="profile-dashboard" />
        <ListRow title="Meal names" icon={UtensilsCrossed} value={`${p.mealSlots.length}`} onPress={() => router.push('/profile/meals')} testID="profile-meals" />
      </SettingsGroup>

      <SettingsGroup title="Account and data">
        {cloud ? (
          <ListRow title="Account and sign-in" subtitle="Email, password and linked accounts" icon={UserCog} onPress={() => router.push('/profile/account')} testID="profile-account" />
        ) : null}
        <ListRow title="Privacy and data" subtitle="Hide numbers, export or delete" icon={Shield} onPress={() => router.push('/profile/privacy')} testID="profile-privacy" />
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

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  identityText: { flex: 1, gap: SPACING.xxs, alignItems: 'flex-start' },
  addName: { marginLeft: -SPACING.sm },
});
