/**
 * Web build: the browser version doesn't schedule notifications. The rest timer still alerts
 * in the page while it is open.
 */
export function configureNotifications(): void {}

export type PermissionResult = 'granted' | 'denied' | 'blocked';

export async function notificationPermission(): Promise<PermissionResult> {
  return 'blocked';
}

export async function requestNotificationPermission(): Promise<PermissionResult> {
  return 'blocked';
}

export async function scheduleRestEnd(_endsAt: number, _nextLabel: string | null): Promise<string | null> {
  return null;
}

export async function cancelScheduled(_id: string | null | undefined): Promise<void> {}

export interface ScheduledReminder {
  id: string;
  title: string;
  body: string;
  hour: number;
  minute: number;
  weekday: number | null;
  url: string;
}

export async function syncReminders(_reminders: readonly ScheduledReminder[]): Promise<void> {}

export function useNotificationTaps(_open: (url: unknown) => void): void {}
