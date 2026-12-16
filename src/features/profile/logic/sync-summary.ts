import type { Tone } from '@/components/ui/display';
import type { SyncState } from '@/services/data/DataProvider';
import type { SyncTableName } from '@/services/sync/tables';

/** One-word sync state for the Profile list. */
export function syncSummary(s: Pick<SyncState, 'status' | 'pending' | 'rejected'>): string {
  if (s.rejected > 0) return 'Needs attention';
  if (s.status === 'offline') return s.pending > 0 ? `${s.pending} waiting` : 'Offline';
  if (s.status === 'syncing') return 'Syncing…';
  if (s.status === 'error' || s.status === 'auth_required') return 'Paused';
  if (s.pending > 0) return `${s.pending} waiting`;
  return 'Up to date';
}

export const TABLE_LABELS: Record<SyncTableName, string> = {
  profiles: 'Profile and settings',
  exercises: 'Custom exercise',
  exercise_favorites: 'Favorite exercise',
  nutrition_targets: 'Targets',
  body_measurements: 'Measurement',
  routines: 'Routine',
  workout_sessions: 'Workout',
  custom_foods: 'Custom food',
  food_favorites: 'Favorite food',
  recipes: 'Recipe',
  diary_entries: 'Food log entry',
  water_logs: 'Water',
};

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(then: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function describeSyncState(s: SyncState, now: number): { title: string; detail: string; tone: Tone } {
  const last = s.lastSyncedAt ? `Last synced ${timeAgo(s.lastSyncedAt, now)}.` : 'Not synced yet on this device.';
  const waiting = s.pending > 0 ? ` ${s.pending} ${s.pending === 1 ? 'change is' : 'changes are'} waiting to upload.` : '';
  if (s.rejected > 0) {
    return { title: 'Some changes need attention', detail: `${s.rejected} ${s.rejected === 1 ? 'change' : 'changes'} couldn’t be saved to your account. ${last}`, tone: 'danger' };
  }
  switch (s.status) {
    case 'syncing':
      return { title: 'Syncing…', detail: last, tone: 'hydration' };
    case 'offline':
      return { title: 'You’re offline', detail: `Everything is saved on this device and will sync when you reconnect.${waiting}`, tone: 'neutral' };
    case 'auth_required':
      return { title: 'Sign-in needed', detail: `Sign in again to keep backing up your data.${waiting}`, tone: 'motivation' };
    case 'error':
      return { title: 'Sync paused', detail: `We’ll keep trying in the background.${waiting} ${last}`.trim(), tone: 'motivation' };
    default:
      return { title: s.pending > 0 ? 'Waiting to sync' : 'Up to date', detail: `${last}${waiting}`, tone: s.pending > 0 ? 'hydration' : 'accent' };
  }
}
