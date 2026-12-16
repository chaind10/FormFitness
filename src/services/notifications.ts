/**
 * Local notifications (rest timer and reminders). Nothing here contacts a server: remote push
 * needs a push service and an EAS project, which are configured separately (docs/RELEASE.md).
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

const REST_CHANNEL = 'rest-timer';
const REMINDER_CHANNEL = 'reminders';
let configured = false;

/** Call once at startup. Foreground rest alerts are shown in-app, so the system banner is muted. */
export function configureNotifications(): void {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const kind = notification.request.content.data?.kind;
      const inApp = kind === 'rest-timer';
      return { shouldShowBanner: !inApp, shouldShowList: !inApp, shouldPlaySound: !inApp, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync(REST_CHANNEL, {
      name: 'Rest timer',
      description: 'Tells you when your rest between sets is over.',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
    }).catch(() => undefined);
    void Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Reminders',
      description: 'Workout, water and meal reminders you turn on.',
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
  }
}

export type PermissionResult = 'granted' | 'denied' | 'blocked';

export async function notificationPermission(): Promise<PermissionResult> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'granted';
    return current.canAskAgain ? 'denied' : 'blocked';
  } catch {
    return 'blocked';
  }
}

/** Asks only when the person turns something on, never at launch. */
export async function requestNotificationPermission(): Promise<PermissionResult> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'granted';
    if (!current.canAskAgain) return 'blocked';
    const next = await Notifications.requestPermissionsAsync();
    if (next.granted) return 'granted';
    return next.canAskAgain ? 'denied' : 'blocked';
  } catch {
    return 'blocked';
  }
}

/** Schedules the "rest is over" alert. Returns the id to cancel it, or null if not allowed. */
export async function scheduleRestEnd(endsAt: number, nextLabel: string | null): Promise<string | null> {
  if (endsAt <= Date.now() + 1000) return null;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return null;
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Rest is over',
        body: nextLabel ? `Up next: ${nextLabel.slice(0, 80)}` : 'Time for your next set.',
        data: { kind: 'rest-timer' },
        sound: 'default',
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt, channelId: REST_CHANNEL },
    });
  } catch {
    return null;
  }
}

export async function cancelScheduled(id: string | null | undefined): Promise<void> {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Already delivered or removed.
  }
}

export interface DailyReminder {
  id: string;
  title: string;
  body: string;
  hour: number;
  minute: number;
}

/** Replaces FORM's scheduled reminders with the given set (rest alerts are left alone). */
export async function syncDailyReminders(reminders: readonly DailyReminder[]): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.content.data?.kind === 'reminder')
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
    if (reminders.length === 0) return;
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    for (const r of reminders) {
      await Notifications.scheduleNotificationAsync({
        identifier: `reminder-${r.id}`,
        content: { title: r.title, body: r.body, data: { kind: 'reminder', reminder: r.id } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: r.hour, minute: r.minute, channelId: REMINDER_CHANNEL },
      });
    }
  } catch {
    // Reminders are best-effort; the app works without them.
  }
}
