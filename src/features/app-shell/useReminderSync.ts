import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { plannedWeekdays } from '@/features/dashboard/useDashboardData';
import { useProfile } from '@/features/profile/hooks';
import { planReminders, reminderSignature, type ReminderPlan } from '@/features/profile/logic/reminders';
import { useRoutines } from '@/features/workouts/hooks';
import { syncReminders, useNotificationTaps } from '@/services/notifications';
import { safeInternalHref } from '@/utils/href';

/**
 * Keeps this device's scheduled reminders in step with the account's settings and routines, and
 * opens the screen a tapped notification points to. Mounted once inside the signed-in app.
 */
export function useReminderSync(): void {
  const profile = useProfile();
  const routines = useRoutines();
  const p = profile.data;
  const plans: ReminderPlan[] | null =
    p && routines.data ? planReminders({ notifications: p.notifications, plannedWeekdays: plannedWeekdays(routines.data), weekStartsOn: p.weekStartsOn }) : null;
  const latest = useRef<ReminderPlan[] | null>(null);
  const lastSignature = useRef<string | null>(null);

  useEffect(() => {
    latest.current = plans;
    if (!plans) return;
    const signature = reminderSignature(plans);
    if (signature === lastSignature.current) return;
    lastSignature.current = signature;
    void syncReminders(plans);
  }, [plans]);

  // Notification permission may have been granted in system settings while the app was away.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && latest.current) void syncReminders(latest.current);
    });
    return () => sub.remove();
  }, []);

  useNotificationTaps((url) => {
    const href = safeInternalHref(url);
    // navigate, not push: tapping a rest alert while the workout is open must not stack a second copy.
    if (href) router.navigate(href);
  });
}
