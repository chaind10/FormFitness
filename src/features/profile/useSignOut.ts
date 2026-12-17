import { useState } from 'react';

import { useDialog } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { leaveLocalMode } from '@/features/auth/AuthProvider';
import { signOut } from '@/features/auth/service';
import { useActiveWorkout } from '@/features/workouts/active/ActiveWorkoutProvider';
import { useData } from '@/services/data/DataProvider';
import { syncReminders } from '@/services/notifications';
import { friendlyError } from '@/utils/errors';

export interface SignOutOptions {
  /** Also ends sessions on the person's other devices. */
  everywhere?: boolean;
}

/**
 * Signs out safely: a workout in progress must be finished first, a last sync runs, and unsynced
 * changes are never dropped without an explicit "sign out anyway". This device's copy of the
 * account is deleted afterwards, and reminders stop.
 */
export function useSignOut() {
  const activeSession = useActiveWorkout((s) => s.session);
  return useSignOutFlow(Boolean(activeSession));
}

/**
 * The sign-out flow for screens outside the app's workout provider, such as onboarding, where no
 * workout can be in progress yet. Everything else is the same as useSignOut.
 */
export function useSignOutFlow(workoutInProgress = false) {
  const data = useData();
  const dialog = useDialog();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async ({ everywhere = false }: SignOutOptions = {}) => {
    if (busy) return;
    if (workoutInProgress) {
      await dialog.alert({
        title: 'Finish your workout first',
        message: 'You have a workout in progress. Finish or discard it before signing out.',
      });
      return;
    }

    if (data.mode === 'local') {
      const ok = await dialog.confirm({
        title: 'Leave device-only mode?',
        message: 'Your data stays on this device, and you can come back to it from the welcome screen.',
        confirmLabel: 'Leave',
      });
      if (!ok) return;
      await syncReminders([]);
      leaveLocalMode();
      return;
    }

    setBusy(true);
    let cancelWipe: (() => void) | null = null;
    try {
      const unsynced = await data.finalSync().catch(() => -1);
      const ok =
        unsynced === 0
          ? await dialog.confirm({
              title: everywhere ? 'Sign out everywhere?' : 'Sign out?',
              message: everywhere
                ? 'You’ll be signed out on all your devices. Your data stays safe in your account.'
                : 'Your data stays safe in your account. Sign in again to pick up where you left off.',
              confirmLabel: 'Sign out',
            })
          : await dialog.confirm({
              title: 'Some changes haven’t synced',
              message:
                unsynced > 0
                  ? `${unsynced} ${unsynced === 1 ? 'change on this device hasn’t' : 'changes on this device haven’t'} reached your account yet. If you sign out now, ${unsynced === 1 ? 'it' : 'they'} will be lost. Connect to the internet and try again to keep ${unsynced === 1 ? 'it' : 'them'}.`
                  : 'We couldn’t check whether everything has synced. If you sign out now, recent changes may be lost.',
              confirmLabel: 'Sign out anyway',
              destructive: true,
            });
      if (!ok) return;
      await syncReminders([]);
      cancelWipe = data.wipeOnClose();
      await signOut(everywhere ? 'global' : 'local');
    } catch (e) {
      cancelWipe?.();
      toast.show(friendlyError(e, 'Could not sign out. Please try again.'), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return { signOut: run, busy };
}
