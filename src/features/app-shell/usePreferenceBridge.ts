import { useEffect } from 'react';

import { PENDING_NAME_PREF } from '@/features/auth/service';
import { useUpdateProfile } from '@/features/profile/hooks';
import type { Profile } from '@/features/profile/types';
import { setHapticsEnabled } from '@/services/haptics';
import { getDevicePref, setDevicePref } from '@/services/storage/device-prefs';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Keeps device-level behaviour in step with the account's settings: theme and haptics follow the
 * profile (which syncs across devices), and a name shared by Sign in with Apple is saved once.
 */
export function usePreferenceBridge(profile: Profile | null | undefined): void {
  const { preference, setPreference } = useTheme();
  const update = useUpdateProfile();

  useEffect(() => {
    if (profile && profile.theme !== preference) setPreference(profile.theme);
    // Only react to the account's value changing, not to local preference changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.theme]);

  useEffect(() => {
    if (profile) setHapticsEnabled(profile.hapticsEnabled);
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const pending = getDevicePref(PENDING_NAME_PREF);
    if (!pending) return;
    setDevicePref(PENDING_NAME_PREF, null);
    if (!profile.displayName) update.mutate({ displayName: pending });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);
}
