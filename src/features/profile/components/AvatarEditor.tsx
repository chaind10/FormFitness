import { Camera, ImageIcon, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { ActionSheet } from '@/components/ui/ActionSheet';
import { Avatar } from '@/components/ui/display';
import { PressableScale } from '@/components/ui/PressableScale';
import { useToast } from '@/components/ui/Toast';
import { pickAvatar, removeAvatarFile, uploadAvatar, useAvatarUrl, type PickSource } from '@/features/profile/avatar';
import { useUpdateProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { friendlyError } from '@/utils/errors';

/** The profile photo, with options to take, choose or remove one (accounts only). Sits on a card. */
export function AvatarEditor({
  profile,
  userId,
  name,
  editable,
  size = 88,
}: {
  profile: Profile;
  userId: string;
  name: string | null;
  editable: boolean;
  size?: number;
}) {
  const { colors } = useTheme();
  const toast = useToast();
  const update = useUpdateProfile();
  const avatar = useAvatarUrl(profile.avatarPath);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const replace = async (source: PickSource) => {
    setMenuOpen(false);
    try {
      const uri = await pickAvatar(source);
      if (!uri) return;
      setBusy(true);
      const previous = profile.avatarPath;
      const path = await uploadAvatar(userId, uri);
      await update.mutateAsync({ avatarPath: path });
      await removeAvatarFile(previous);
      haptics.success();
      toast.show('Profile photo updated.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not update your photo. Please try again.'), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setMenuOpen(false);
    const previous = profile.avatarPath;
    if (!previous) return;
    setBusy(true);
    try {
      await update.mutateAsync({ avatarPath: null });
      await removeAvatarFile(previous);
      toast.show('Profile photo removed.');
    } catch (e) {
      toast.show(friendlyError(e, 'Could not remove your photo. Please try again.'), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // The camera badge shrinks with the photo but stays easy to see.
  const badge = Math.max(22, Math.round(size * 0.34));
  const picture = (
    <View style={{ width: size, height: size }}>
      <Avatar name={name} uri={avatar.data ?? null} size={size} />
      {busy ? (
        <View style={[styles.overlay, { backgroundColor: colors.scrim, borderRadius: size / 2 }]}>
          <ActivityIndicator color="#FFFFFF" accessibilityLabel="Updating photo" />
        </View>
      ) : null}
      {editable && !busy ? (
        <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2, backgroundColor: colors.accent, borderColor: colors.surface }]}>
          <Camera size={Math.round(badge * 0.46)} color={colors.onAccent} />
        </View>
      ) : null}
    </View>
  );

  if (!editable) return picture;
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={profile.avatarPath ? 'Change profile photo' : 'Add a profile photo'}
        onPress={() => setMenuOpen(true)}
        disabled={busy}
        testID="avatar-editor"
      >
        {picture}
      </PressableScale>
      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Profile photo"
        subtitle="Only you can see it. Photos are stored privately with your account."
        actions={[
          { key: 'camera', label: 'Take a photo', icon: Camera, disabled: Platform.OS === 'web', onPress: () => void replace('camera') },
          { key: 'library', label: 'Choose from library', icon: ImageIcon, onPress: () => void replace('library') },
          { key: 'remove', label: 'Remove photo', icon: Trash2, destructive: true, disabled: !profile.avatarPath, onPress: () => void remove() },
        ]}
        testID="avatar-menu"
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
