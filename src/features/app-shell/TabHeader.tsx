import { router } from 'expo-router';
import { CloudOff, TriangleAlert } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/display';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/AuthProvider';
import { useAvatarUrl } from '@/features/profile/avatar';
import { useProfile } from '@/features/profile/hooks';
import { useSyncStore } from '@/services/data/DataProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING } from '@/theme/tokens';

export interface TabHeaderProps {
  title: string;
  subtitle?: string | null;
  /** Extra actions shown before the profile button. */
  actions?: ReactNode;
}

/** Header for the five tab roots: title on the left, profile (and sync state) on the right. */
export function TabHeader({ title, subtitle, actions }: TabHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text variant="title" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="supporting" color="textSecondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.actions}>
        {actions}
        <SyncIndicator />
        <ProfileButton />
      </View>
    </View>
  );
}

/** Only shown when something needs attention; a healthy sync stays quiet. */
function SyncIndicator() {
  const { colors } = useTheme();
  const status = useSyncStore((s) => s.status);
  const pending = useSyncStore((s) => s.pending);
  const rejected = useSyncStore((s) => s.rejected);
  const auth = useAuth();
  if (auth.status !== 'signed-in' || auth.mode !== 'cloud') return null;
  const problem = rejected > 0 || status === 'error' || status === 'auth_required';
  const offline = status === 'offline' && pending > 0;
  if (!problem && !offline) return null;
  const label = problem ? 'Some changes need attention. Open sync details' : 'Offline. Changes will sync when you reconnect. Open sync details';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => router.push('/profile/sync')}
      style={styles.sync}
      testID="sync-indicator"
    >
      {problem ? <TriangleAlert size={20} color={colors.motivationText} /> : <CloudOff size={20} color={colors.textSecondary} />}
    </Pressable>
  );
}

function ProfileButton() {
  const profile = useProfile();
  const auth = useAuth();
  const avatar = useAvatarUrl(profile.data?.avatarPath);
  const email = auth.status === 'signed-in' ? auth.user.email : null;
  const name = profile.data?.displayName ?? email ?? null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      hitSlop={4}
      onPress={() => router.push('/profile')}
      style={styles.avatar}
      testID="open-profile"
    >
      <Avatar name={name} uri={avatar.data ?? null} size={40} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 56 },
  text: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  sync: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
