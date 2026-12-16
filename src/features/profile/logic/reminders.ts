/**
 * Turns notification settings into the local reminders to schedule. Pure, so the schedule can be
 * tested without a device. Wording is encouraging and never guilt-based.
 */
import { REMINDER_TIME_RE, type NotificationPreferences } from '@/features/profile/types';
import type { Weekday } from '@/utils/dates';

export interface ReminderPlan {
  /** Stable id, so rescheduling replaces rather than duplicates. */
  id: string;
  title: string;
  body: string;
  hour: number;
  minute: number;
  /** Repeats weekly on this day (0 = Sunday); null repeats daily. */
  weekday: Weekday | null;
  /** App screen to open when the reminder is tapped. */
  url: string;
}

export const WATER_REMINDER_TIMES = ['10:00', '13:00', '16:00'] as const;
export const WEEKLY_SUMMARY_TIME = '18:00';
export const REMINDER_STEP_MINUTES = 15;
export const MINUTES_PER_DAY = 24 * 60;

export function parseReminderTime(value: string): { hour: number; minute: number } | null {
  if (!REMINDER_TIME_RE.test(value)) return null;
  const [h, m] = value.split(':');
  return { hour: Number(h), minute: Number(m) };
}

/** "17:30" → 1050 minutes after midnight; invalid input gives the fallback. */
export function reminderTimeToMinutes(value: string, fallback = 0): number {
  const t = parseReminderTime(value);
  return t ? t.hour * 60 + t.minute : fallback;
}

/** 1050 → "17:30". Wraps around midnight and snaps to whole minutes. */
export function minutesToReminderTime(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.round(minutes) : 0;
  const wrapped = ((safe % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Shows a time the way the device's locale writes it, e.g. "5:30 PM" or "17:30". */
export function formatReminderTime(value: string, locale?: string): string {
  const t = parseReminderTime(value);
  if (!t) return value;
  const date = new Date(2000, 0, 1, t.hour, t.minute);
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
}

export function planReminders(params: {
  notifications: NotificationPreferences;
  /** Days with a planned routine; workout reminders go out only on those days when there are any. */
  plannedWeekdays: ReadonlySet<Weekday>;
  weekStartsOn: Weekday;
}): ReminderPlan[] {
  const { notifications: n, plannedWeekdays, weekStartsOn } = params;
  const plans: ReminderPlan[] = [];

  if (n.workoutReminders) {
    const t = parseReminderTime(n.workoutReminderTime) ?? { hour: 17, minute: 30 };
    const days = [...plannedWeekdays].sort((a, b) => a - b);
    if (days.length > 0) {
      for (const weekday of days) {
        plans.push({
          id: `workout-${weekday}`,
          title: 'Workout planned for today',
          body: 'Your routine is ready when you are. A shorter session still counts.',
          ...t,
          weekday,
          url: '/train',
        });
      }
    } else {
      plans.push({
        id: 'workout-daily',
        title: 'Time to move?',
        body: 'A short workout or a walk both count. Open FORM to log it.',
        ...t,
        weekday: null,
        url: '/train',
      });
    }
  }

  if (n.hydrationReminders) {
    WATER_REMINDER_TIMES.forEach((time, i) => {
      const t = parseReminderTime(time)!;
      plans.push({ id: `water-${i}`, title: 'Water break', body: 'A glass of water now keeps your day on track.', ...t, weekday: null, url: '/nutrition' });
    });
  }

  if (n.mealReminders) {
    const t = parseReminderTime(n.mealReminderTime) ?? { hour: 20, minute: 0 };
    plans.push({
      id: 'meals-daily',
      title: 'Log today’s meals',
      body: 'A quick log keeps your nutrition picture accurate. Skip it if today isn’t a logging day.',
      ...t,
      weekday: null,
      url: '/nutrition',
    });
  }

  if (n.weeklySummary) {
    // The evening of the last day of the person's week.
    const lastDay = ((weekStartsOn + 6) % 7) as Weekday;
    plans.push({
      id: 'weekly-summary',
      title: 'Your week in review',
      body: 'See how your training, food and water went this week.',
      ...parseReminderTime(WEEKLY_SUMMARY_TIME)!,
      weekday: lastDay,
      url: '/progress',
    });
  }

  return plans;
}

/** A compact fingerprint, so an unchanged plan isn't rescheduled on every render. */
export function reminderSignature(plans: readonly ReminderPlan[]): string {
  return plans.map((p) => `${p.id}@${p.weekday ?? '*'}:${p.hour}:${p.minute}`).join('|');
}
