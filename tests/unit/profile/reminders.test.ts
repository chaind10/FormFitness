import {
  formatReminderTime,
  MINUTES_PER_DAY,
  minutesToReminderTime,
  parseReminderTime,
  planReminders,
  reminderSignature,
  reminderTimeToMinutes,
  WATER_REMINDER_TIMES,
} from '@/features/profile/logic/reminders';
import { DEFAULT_NOTIFICATIONS, type NotificationPreferences } from '@/features/profile/types';
import { safeInternalHref } from '@/utils/href';
import type { Weekday } from '@/utils/dates';

const allOff: NotificationPreferences = {
  ...DEFAULT_NOTIFICATIONS,
  restTimer: false,
  workoutReminders: false,
  hydrationReminders: false,
  mealReminders: false,
  weeklySummary: false,
};

const plan = (n: Partial<NotificationPreferences>, planned: Weekday[] = [], weekStartsOn: Weekday = 1) =>
  planReminders({ notifications: { ...allOff, ...n }, plannedWeekdays: new Set(planned), weekStartsOn });

describe('reminder times', () => {
  it.each([
    ['00:00', 0, 0],
    ['07:05', 7, 5],
    ['17:30', 17, 30],
    ['23:59', 23, 59],
  ])('parses %s', (text, hour, minute) => {
    expect(parseReminderTime(text)).toEqual({ hour, minute });
  });

  it.each(['24:00', '7:30', '07:60', '07:5', ' 07:30', '07:30 ', '07-30', '', '0730', '99:99', '-1:00', '07:30:00'])('rejects %p', (text) => {
    expect(parseReminderTime(text)).toBeNull();
    expect(reminderTimeToMinutes(text, 42)).toBe(42);
  });

  it('converts to and from minutes after midnight', () => {
    expect(reminderTimeToMinutes('17:30')).toBe(1050);
    expect(minutesToReminderTime(1050)).toBe('17:30');
    expect(minutesToReminderTime(0)).toBe('00:00');
    expect(minutesToReminderTime(MINUTES_PER_DAY - 1)).toBe('23:59');
  });

  it('wraps around midnight in both directions', () => {
    expect(minutesToReminderTime(MINUTES_PER_DAY)).toBe('00:00');
    expect(minutesToReminderTime(MINUTES_PER_DAY + 15)).toBe('00:15');
    expect(minutesToReminderTime(-15)).toBe('23:45');
    expect(minutesToReminderTime(-MINUTES_PER_DAY * 3 - 1)).toBe('23:59');
    expect(minutesToReminderTime(Number.MAX_SAFE_INTEGER)).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
  });

  it('snaps fractions and survives non-finite input', () => {
    expect(minutesToReminderTime(59.6)).toBe('01:00');
    expect(minutesToReminderTime(Number.NaN)).toBe('00:00');
    expect(minutesToReminderTime(Number.POSITIVE_INFINITY)).toBe('00:00');
  });

  it('formats for the locale and leaves invalid text as it is', () => {
    expect(formatReminderTime('17:30', 'en-US')).toBe('5:30 PM');
    expect(formatReminderTime('17:30', 'en-GB')).toBe('17:30');
    expect(formatReminderTime('nonsense', 'en-US')).toBe('nonsense');
  });
});

describe('planReminders', () => {
  it('plans nothing when everything is off', () => {
    expect(plan({})).toEqual([]);
  });

  it('reminds daily about workouts when no routine is planned', () => {
    const plans = plan({ workoutReminders: true, workoutReminderTime: '06:45' });
    expect(plans).toEqual([expect.objectContaining({ id: 'workout-daily', hour: 6, minute: 45, weekday: null, url: '/train' })]);
  });

  it('reminds only on planned days, in weekday order, with one id per day', () => {
    const plans = plan({ workoutReminders: true }, [5, 1, 3]);
    expect(plans.map((p) => [p.id, p.weekday])).toEqual([
      ['workout-1', 1],
      ['workout-3', 3],
      ['workout-5', 5],
    ]);
    expect(new Set(plans.map((p) => p.id)).size).toBe(plans.length);
  });

  it('handles a routine every day of the week', () => {
    const plans = plan({ workoutReminders: true }, [0, 1, 2, 3, 4, 5, 6]);
    expect(plans).toHaveLength(7);
    expect(plans.every((p) => p.weekday !== null)).toBe(true);
  });

  it('falls back to default times when a stored time is malformed', () => {
    const plans = plan({ workoutReminders: true, workoutReminderTime: '25:00', mealReminders: true, mealReminderTime: '' });
    expect(plans.find((p) => p.id === 'workout-daily')).toMatchObject({ hour: 17, minute: 30 });
    expect(plans.find((p) => p.id === 'meals-daily')).toMatchObject({ hour: 20, minute: 0 });
  });

  it('spreads water reminders through the day', () => {
    const plans = plan({ hydrationReminders: true });
    expect(plans).toHaveLength(WATER_REMINDER_TIMES.length);
    expect(plans.map((p) => `${p.hour}:${p.minute}`)).toEqual(['10:0', '13:0', '16:0']);
    expect(plans.every((p) => p.weekday === null && p.url === '/nutrition')).toBe(true);
  });

  it.each([
    [1, 0],
    [0, 6],
    [6, 5],
  ] as [Weekday, Weekday][])('sends the weekly summary on the last day of a week starting on %i', (start, last) => {
    const [summary] = plan({ weeklySummary: true }, [], start);
    expect(summary).toMatchObject({ id: 'weekly-summary', weekday: last, hour: 18, minute: 0, url: '/progress' });
  });

  it('uses encouraging wording and only safe in-app links', () => {
    const plans = plan(
      { workoutReminders: true, hydrationReminders: true, mealReminders: true, weeklySummary: true },
      [1, 4],
    );
    for (const p of plans) {
      expect(safeInternalHref(p.url)).toBe(p.url);
      expect(`${p.title} ${p.body}`).not.toMatch(/fail|lazy|guilt|missed|don['’]t forget|should have/i);
      expect(p.hour).toBeGreaterThanOrEqual(0);
      expect(p.hour).toBeLessThan(24);
    }
    expect(new Set(plans.map((p) => p.id)).size).toBe(plans.length);
  });
});

describe('reminderSignature', () => {
  it('changes only when the schedule changes', () => {
    const a = plan({ workoutReminders: true, workoutReminderTime: '07:00' }, [1]);
    const b = plan({ workoutReminders: true, workoutReminderTime: '07:00' }, [1]);
    const c = plan({ workoutReminders: true, workoutReminderTime: '07:15' }, [1]);
    const d = plan({ workoutReminders: true, workoutReminderTime: '07:00' }, [2]);
    expect(reminderSignature(a)).toBe(reminderSignature(b));
    expect(reminderSignature(a)).not.toBe(reminderSignature(c));
    expect(reminderSignature(a)).not.toBe(reminderSignature(d));
    expect(reminderSignature([])).toBe('');
  });
});
