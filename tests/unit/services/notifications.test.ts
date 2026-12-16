/**
 * Local notifications: permission states, the rest-timer alert and reminder scheduling. Nothing
 * here may contact a server, and a broken reminder must never stop the others.
 */
import {
  cancelScheduled,
  isSchedulable,
  notificationPermission,
  requestNotificationPermission,
  scheduleRestEnd,
  syncReminders,
  type ScheduledReminder,
} from '@/services/notifications';

const mockN = {
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
};

jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', WEEKLY: 'weekly' },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: () => mockN.getPermissionsAsync(),
  requestPermissionsAsync: () => mockN.requestPermissionsAsync(),
  scheduleNotificationAsync: (request: unknown) => mockN.scheduleNotificationAsync(request),
  cancelScheduledNotificationAsync: (id: string) => mockN.cancelScheduledNotificationAsync(id),
  getAllScheduledNotificationsAsync: () => mockN.getAllScheduledNotificationsAsync(),
  useLastNotificationResponse: () => null,
  clearLastNotificationResponseAsync: jest.fn(async () => undefined),
}));

const NOW = Date.parse('2026-12-16T12:00:00.000Z');

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockN.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
  mockN.requestPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
  mockN.scheduleNotificationAsync.mockImplementation(async (r: { identifier?: string }) => r.identifier ?? 'generated-id');
  mockN.cancelScheduledNotificationAsync.mockResolvedValue(undefined);
  mockN.getAllScheduledNotificationsAsync.mockResolvedValue([]);
});

describe('permissions', () => {
  it.each([
    [{ granted: true, canAskAgain: true }, 'granted'],
    [{ granted: false, canAskAgain: true }, 'denied'],
    [{ granted: false, canAskAgain: false }, 'blocked'],
  ])('reports %p as %s', async (state, expected) => {
    mockN.getPermissionsAsync.mockResolvedValue(state);
    expect(await notificationPermission()).toBe(expected);
  });

  it('treats a failing permission check as blocked', async () => {
    mockN.getPermissionsAsync.mockRejectedValue(new Error('no module'));
    expect(await notificationPermission()).toBe('blocked');
  });

  it('does not ask again when already granted', async () => {
    expect(await requestNotificationPermission()).toBe('granted');
    expect(mockN.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not show a prompt the system will refuse', async () => {
    mockN.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await requestNotificationPermission()).toBe('blocked');
    expect(mockN.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it.each([
    [{ granted: true, canAskAgain: true }, 'granted'],
    [{ granted: false, canAskAgain: true }, 'denied'],
    [{ granted: false, canAskAgain: false }, 'blocked'],
  ])('asks, and reports the answer %p as %s', async (answer, expected) => {
    mockN.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    mockN.requestPermissionsAsync.mockResolvedValue(answer);
    expect(await requestNotificationPermission()).toBe(expected);
  });
});

describe('scheduleRestEnd', () => {
  it('schedules an alert that opens the active workout', async () => {
    const id = await scheduleRestEnd(NOW + 90_000, 'Bench press');
    expect(id).toBe('generated-id');
    expect(mockN.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: { title: 'Rest is over', body: 'Up next: Bench press', data: { kind: 'rest-timer', url: '/workout/active' }, sound: 'default' },
      trigger: { type: 'date', date: NOW + 90_000, channelId: 'rest-timer' },
    });
  });

  it('uses a general message when the next exercise is unknown', async () => {
    await scheduleRestEnd(NOW + 90_000, null);
    expect(mockN.scheduleNotificationAsync.mock.calls[0][0].content.body).toBe('Time for your next set.');
  });

  it('keeps a very long exercise name short', async () => {
    await scheduleRestEnd(NOW + 90_000, 'x'.repeat(500));
    expect(mockN.scheduleNotificationAsync.mock.calls[0][0].content.body).toBe(`Up next: ${'x'.repeat(80)}`);
  });

  it.each([NOW, NOW + 1000, NOW - 60_000, Number.NaN, Number.POSITIVE_INFINITY])('schedules nothing for an end time of %p', async (endsAt) => {
    expect(await scheduleRestEnd(endsAt, null)).toBeNull();
    expect(mockN.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('schedules nothing without permission (and never asks mid-workout)', async () => {
    mockN.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    expect(await scheduleRestEnd(NOW + 90_000, null)).toBeNull();
    expect(mockN.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('returns null if scheduling fails', async () => {
    mockN.scheduleNotificationAsync.mockRejectedValue(new Error('boom'));
    expect(await scheduleRestEnd(NOW + 90_000, null)).toBeNull();
  });
});

describe('cancelScheduled', () => {
  it('cancels by id', async () => {
    await cancelScheduled('abc');
    expect(mockN.cancelScheduledNotificationAsync).toHaveBeenCalledWith('abc');
  });

  it.each([null, undefined, ''])('does nothing without an id (%p)', async (id) => {
    await cancelScheduled(id);
    expect(mockN.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  });

  it('ignores an alert that was already delivered', async () => {
    mockN.cancelScheduledNotificationAsync.mockRejectedValue(new Error('not found'));
    await expect(cancelScheduled('abc')).resolves.toBeUndefined();
  });
});

const daily: ScheduledReminder = { id: 'meals-daily', title: 'Log your meals', body: 'A quick check-in.', hour: 19, minute: 30, weekday: null, url: '/nutrition' };
const monday: ScheduledReminder = { id: 'workout-1', title: 'Workout day', body: 'Your routine is ready.', hour: 7, minute: 0, weekday: 1, url: '/train' };

describe('syncReminders', () => {
  it('replaces only FORM reminders and leaves the rest alert alone', async () => {
    mockN.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'reminder-old', content: { data: { kind: 'reminder' } } },
      { identifier: 'rest', content: { data: { kind: 'rest-timer' } } },
      { identifier: 'other', content: { data: null } },
    ]);
    await syncReminders([daily]);
    expect(mockN.cancelScheduledNotificationAsync.mock.calls).toEqual([['reminder-old']]);
  });

  it('schedules daily and weekly reminders, numbering weekdays 1 (Sunday) to 7', async () => {
    await syncReminders([daily, monday, { ...monday, id: 'workout-0', weekday: 0 }, { ...monday, id: 'workout-6', weekday: 6 }]);
    const triggers = mockN.scheduleNotificationAsync.mock.calls.map(([r]) => r.trigger);
    expect(triggers).toEqual([
      { type: 'daily', hour: 19, minute: 30, channelId: 'reminders' },
      { type: 'weekly', weekday: 2, hour: 7, minute: 0, channelId: 'reminders' },
      { type: 'weekly', weekday: 1, hour: 7, minute: 0, channelId: 'reminders' },
      { type: 'weekly', weekday: 7, hour: 7, minute: 0, channelId: 'reminders' },
    ]);
    expect(mockN.scheduleNotificationAsync.mock.calls[0][0]).toMatchObject({
      identifier: 'reminder-meals-daily',
      content: { title: 'Log your meals', data: { kind: 'reminder', reminder: 'meals-daily', url: '/nutrition' } },
    });
  });

  it('clears reminders and schedules nothing when the list is empty (sign-out)', async () => {
    mockN.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'reminder-a', content: { data: { kind: 'reminder' } } }]);
    await syncReminders([]);
    expect(mockN.cancelScheduledNotificationAsync).toHaveBeenCalledWith('reminder-a');
    expect(mockN.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mockN.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('clears old reminders even without permission to schedule new ones', async () => {
    mockN.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'reminder-a', content: { data: { kind: 'reminder' } } }]);
    mockN.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    await syncReminders([daily]);
    expect(mockN.cancelScheduledNotificationAsync).toHaveBeenCalledWith('reminder-a');
    expect(mockN.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('keeps scheduling the others when one fails', async () => {
    mockN.scheduleNotificationAsync.mockRejectedValueOnce(new Error('limit reached'));
    await syncReminders([daily, monday]);
    expect(mockN.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
  });

  it('skips a reminder with an impossible time instead of failing them all', async () => {
    await syncReminders([{ ...daily, id: 'bad', hour: 24 }, monday]);
    expect(mockN.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mockN.scheduleNotificationAsync.mock.calls[0][0].identifier).toBe('reminder-workout-1');
  });

  it('keeps titles and bodies short', async () => {
    await syncReminders([{ ...daily, title: 't'.repeat(300), body: 'b'.repeat(300) }]);
    const content = mockN.scheduleNotificationAsync.mock.calls[0][0].content;
    expect(content.title).toHaveLength(80);
    expect(content.body).toHaveLength(160);
  });

  it('never throws', async () => {
    mockN.getAllScheduledNotificationsAsync.mockRejectedValue(new Error('native module missing'));
    await expect(syncReminders([daily])).resolves.toBeUndefined();
  });
});

describe('isSchedulable', () => {
  it('accepts real times', () => {
    expect(isSchedulable(daily)).toBe(true);
    expect(isSchedulable({ ...daily, hour: 0, minute: 0 })).toBe(true);
    expect(isSchedulable({ ...daily, hour: 23, minute: 59 })).toBe(true);
    expect(isSchedulable(monday)).toBe(true);
  });

  it.each<[string, Partial<ScheduledReminder>]>([
    ['hour 24', { hour: 24 }],
    ['hour -1', { hour: -1 }],
    ['minute 60', { minute: 60 }],
    ['fractional hour', { hour: 7.5 }],
    ['NaN minute', { minute: Number.NaN }],
    ['weekday 7', { weekday: 7 }],
    ['weekday -1', { weekday: -1 }],
    ['external url', { url: 'https://example.com' }],
    ['protocol-relative url', { url: '//example.com/path' }],
    ['empty id', { id: '' }],
    ['id with spaces', { id: 'a b' }],
  ])('refuses %s', (_label, change) => {
    expect(isSchedulable({ ...daily, ...change })).toBe(false);
  });
});
