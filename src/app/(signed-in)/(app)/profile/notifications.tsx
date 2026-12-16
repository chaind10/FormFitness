import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Stepper, SwitchRow } from '@/components/ui/controls';
import { ErrorState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useProfile } from '@/features/profile/hooks';
import {
  formatReminderTime,
  minutesToReminderTime,
  MINUTES_PER_DAY,
  REMINDER_STEP_MINUTES,
  reminderTimeToMinutes,
  WATER_REMINDER_TIMES,
  WEEKLY_SUMMARY_TIME,
} from '@/features/profile/logic/reminders';
import type { NotificationPreferences } from '@/features/profile/types';
import { useProfileSetting } from '@/features/profile/useProfileSetting';
import { notificationPermission, requestNotificationPermission, type PermissionResult } from '@/services/notifications';
import { SPACING } from '@/theme/tokens';
import { weekdayLong, type Weekday } from '@/utils/dates';

type ToggleKey = 'restTimer' | 'workoutReminders' | 'hydrationReminders' | 'mealReminders' | 'weeklySummary';

function usePermission(): [PermissionResult | null, (next: PermissionResult) => void] {
  const [permission, setPermission] = useState<PermissionResult | null>(null);
  useEffect(() => {
    let active = true;
    const check = () =>
      void notificationPermission().then((p) => {
        if (active) setPermission(p);
      });
    check();
    // The person may change it in system settings and come back.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return [permission, setPermission];
}

export default function NotificationsScreen() {
  const profile = useProfile();
  const { save } = useProfileSetting();
  const [permission, setPermission] = usePermission();
  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;
  if (!profile.data) return <LoadingState />;
  const p = profile.data;
  const n = p.notifications;
  const anyOn = n.restTimer || n.workoutReminders || n.hydrationReminders || n.mealReminders || n.weeklySummary;
  const lastDay = ((p.weekStartsOn + 6) % 7) as Weekday;

  const setNotifications = (patch: Partial<NotificationPreferences>) => save({ notifications: { ...n, ...patch } });

  const toggle = async (key: ToggleKey, value: boolean) => {
    const saved = await setNotifications({ [key]: value });
    // Ask for permission only when the person turns something on.
    if (saved && value && permission !== 'granted' && Platform.OS !== 'web') setPermission(await requestNotificationPermission());
  };

  const timeStepper = (key: 'workoutReminderTime' | 'mealReminderTime', label: string) => (
    <Stepper
      label={label}
      value={reminderTimeToMinutes(n[key])}
      min={0}
      max={MINUTES_PER_DAY - REMINDER_STEP_MINUTES}
      step={REMINDER_STEP_MINUTES}
      format={(m) => formatReminderTime(minutesToReminderTime(m))}
      onChange={(m) => void setNotifications({ [key]: minutesToReminderTime(m) })}
      testID={`time-${key}`}
    />
  );

  return (
    <Screen testID="notifications-screen">
      <ScreenHeader title="Notifications" subtitle="Gentle nudges, only the ones you choose." back />

      {Platform.OS === 'web' ? (
        <InlineAlert tone="info" message="Reminders and rest alerts are delivered by the FORM app on your phone. Your choices here apply there too." />
      ) : permission === 'blocked' && anyOn ? (
        <InlineAlert
          tone="danger"
          title="Notifications are off for FORM"
          message="Turn them on in your device settings to get the reminders below."
          actionLabel="Open settings"
          onAction={() => void Linking.openSettings()}
          testID="notifications-blocked"
        />
      ) : permission === 'denied' && anyOn ? (
        <InlineAlert
          tone="info"
          title="Allow notifications"
          message="FORM needs your permission to send the reminders you turned on."
          actionLabel="Allow"
          onAction={() => void requestNotificationPermission().then(setPermission)}
          testID="notifications-ask"
        />
      ) : null}

      <Group title="Workouts">
        <SwitchRow
          label="Rest timer alerts"
          description="When your rest ends while FORM is in the background."
          value={n.restTimer}
          onValueChange={(v) => void toggle('restTimer', v)}
          testID="toggle-rest"
        />
        <SwitchRow
          label="Workout reminders"
          description="On days with a planned routine, or every day if you haven’t planned any."
          value={n.workoutReminders}
          onValueChange={(v) => void toggle('workoutReminders', v)}
          testID="toggle-workouts"
        />
        {n.workoutReminders ? <TimeRow label="Remind me at">{timeStepper('workoutReminderTime', 'Workout reminder time')}</TimeRow> : null}
      </Group>

      <Group title="Food and water">
        <SwitchRow
          label="Water reminders"
          description={`At ${WATER_REMINDER_TIMES.map((t) => formatReminderTime(t)).join(', ')}.`}
          value={n.hydrationReminders}
          onValueChange={(v) => void toggle('hydrationReminders', v)}
          testID="toggle-water"
        />
        <SwitchRow
          label="Meal logging reminder"
          description="A daily reminder to log what you ate."
          value={n.mealReminders}
          onValueChange={(v) => void toggle('mealReminders', v)}
          testID="toggle-meals"
        />
        {n.mealReminders ? <TimeRow label="Remind me at">{timeStepper('mealReminderTime', 'Meal reminder time')}</TimeRow> : null}
      </Group>

      <Group title="Progress">
        <SwitchRow
          label="Weekly summary"
          description={`${weekdayLong(lastDay)} at ${formatReminderTime(WEEKLY_SUMMARY_TIME)}, at the end of your week.`}
          value={n.weeklySummary}
          onValueChange={(v) => void toggle('weeklySummary', v)}
          testID="toggle-weekly"
        />
      </Group>

      <Text variant="supporting" color="textTertiary">
        Reminders are scheduled on this device and never include your numbers.
      </Text>
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="label" color="textSecondary" accessibilityRole="header">
        {title}
      </Text>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

function TimeRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.timeRow}>
      <Text variant="body" color="textSecondary" style={styles.flex}>
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.xs },
  card: { gap: SPACING.md },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexWrap: 'wrap' },
  flex: { flex: 1, minWidth: 120 },
});
