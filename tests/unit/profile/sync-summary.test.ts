import { describeSyncState, syncSummary, TABLE_LABELS, timeAgo } from '@/features/profile/logic/sync-summary';
import type { SyncState } from '@/services/data/DataProvider';
import { SYNC_TABLE_NAMES } from '@/services/sync/tables';

const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const state = (s: Partial<SyncState>): SyncState => ({ status: 'synced', lastSyncedAt: NOW, pending: 0, rejected: 0, ...s });

describe('timeAgo', () => {
  it.each([
    [0, 'just now'],
    [44, 'just now'],
    [45, '1 minute ago'],
    [89, '1 minute ago'],
    [150, '3 minutes ago'],
    [59 * 60, '59 minutes ago'],
    [60 * 60, '1 hour ago'],
    [23 * 3600, '23 hours ago'],
    [24 * 3600, '1 day ago'],
    [400 * 24 * 3600, '400 days ago'],
  ])('%i seconds → %p', (seconds, text) => {
    expect(timeAgo(NOW - seconds * 1000, NOW)).toBe(text);
  });

  it('never reads as the future when the clock moved backwards', () => {
    expect(timeAgo(NOW + 3_600_000, NOW)).toBe('just now');
  });
});

describe('syncSummary', () => {
  it.each([
    [state({}), 'Up to date'],
    [state({ pending: 3 }), '3 waiting'],
    [state({ status: 'syncing' }), 'Syncing…'],
    [state({ status: 'offline' }), 'Offline'],
    [state({ status: 'offline', pending: 2 }), '2 waiting'],
    [state({ status: 'error' }), 'Paused'],
    [state({ status: 'auth_required', pending: 9 }), 'Paused'],
    [state({ rejected: 1, status: 'syncing' }), 'Needs attention'],
  ])('%o → %p', (s, text) => {
    expect(syncSummary(s)).toBe(text);
  });
});

describe('describeSyncState', () => {
  it('reports up to date with the last sync time', () => {
    expect(describeSyncState(state({ lastSyncedAt: NOW - 5 * 60_000 }), NOW)).toEqual({
      title: 'Up to date',
      detail: 'Last synced 5 minutes ago.',
      tone: 'accent',
    });
  });

  it('says when this device has never synced', () => {
    expect(describeSyncState(state({ status: 'idle', lastSyncedAt: null }), NOW).detail).toBe('Not synced yet on this device.');
  });

  it('counts waiting changes with correct grammar', () => {
    expect(describeSyncState(state({ pending: 1 }), NOW)).toMatchObject({ title: 'Waiting to sync', tone: 'hydration' });
    expect(describeSyncState(state({ pending: 1 }), NOW).detail).toContain('1 change is waiting to upload.');
    expect(describeSyncState(state({ pending: 2 }), NOW).detail).toContain('2 changes are waiting to upload.');
  });

  it('reassures that offline data is safe on the device', () => {
    const d = describeSyncState(state({ status: 'offline', pending: 4 }), NOW);
    expect(d.title).toBe('You’re offline');
    expect(d.detail).toMatch(/saved on this device/);
    expect(d.detail).toMatch(/4 changes are waiting/);
  });

  it('asks for sign-in and explains paused sync without blame', () => {
    expect(describeSyncState(state({ status: 'auth_required' }), NOW).title).toBe('Sign-in needed');
    const paused = describeSyncState(state({ status: 'error', lastSyncedAt: null }), NOW);
    expect(paused.title).toBe('Sync paused');
    expect(paused.detail).toBe('We’ll keep trying in the background. Not synced yet on this device.');
    expect(paused.detail).not.toMatch(/ {2}/);
  });

  it('puts rejected changes first, whatever the status', () => {
    for (const status of ['synced', 'offline', 'syncing', 'error'] as const) {
      const d = describeSyncState(state({ status, rejected: 2 }), NOW);
      expect(d).toMatchObject({ title: 'Some changes need attention', tone: 'danger' });
      expect(d.detail).toMatch(/^2 changes couldn’t be saved/);
    }
    expect(describeSyncState(state({ rejected: 1 }), NOW).detail).toMatch(/^1 change couldn’t/);
  });
});

describe('TABLE_LABELS', () => {
  it('has a readable label for every synced table', () => {
    for (const table of SYNC_TABLE_NAMES) expect(TABLE_LABELS[table]).toMatch(/^[A-Z]/);
  });
});
