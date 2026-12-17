import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CloudOff, TriangleAlert, UserRound, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Wordmark } from '@/components/brand/Wordmark';
import { initialsOf } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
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
  /** False on the Profile screen itself. */
  profileButton?: boolean;
  /** Shows a close button where the profile button sits, for Profile, which that button opens. */
  onClose?: () => void;
  closeLabel?: string;
}

/**
 * Header for the tab roots and Profile: the "form." wordmark with the profile button (and sync
 * state) on one line, then the screen title and a supporting line.
 */
export function TabHeader({ title, subtitle, actions, profileButton = true, onClose, closeLabel = 'Close' }: TabHeaderProps) {
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <Wordmark />
        <View style={styles.actions}>
          {actions}
          <SyncIndicator />
          {profileButton ? <ProfileButton /> : null}
          {onClose ? <IconButton icon={X} accessibilityLabel={closeLabel} onPress={onClose} iconSize={24} testID="header-close" /> : null}
        </View>
      </View>
      <View style={styles.text}>
        <Text variant="title" numberOfLines={2} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="supporting" color="textSecondary">
            {subtitle}
          </Text>
        ) : null}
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

/** The person's photo, or their initials, as in the designs; opens Profile. */
function ProfileButton() {
  const { colors } = useTheme();
  const profile = useProfile();
  const auth = useAuth();
  const avatar = useAvatarUrl(profile.data?.avatarPath);
  const email = auth.status === 'signed-in' ? auth.user.email : null;
  const initials = initialsOf(profile.data?.displayName ?? email ?? null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      hitSlop={4}
      onPress={() => router.push('/profile')}
      style={styles.avatar}
      testID="open-profile"
    >
      {avatar.data ? (
        <Image source={{ uri: avatar.data }} style={styles.photo} contentFit="cover" transition={150} />
      ) : initials ? (
        <Text variant="supportingStrong" weight="bold" color="textSecondary" maxFontSizeMultiplier={1.2}>
          {initials}
        </Text>
      ) : (
        <UserRound size={22} color={colors.textSecondary} strokeWidth={2} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.sm },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  text: { gap: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, marginRight: -SPACING.xs },
  sync: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  photo: { width: 32, height: 32, borderRadius: 16 },
});
