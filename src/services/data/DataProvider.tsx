/**
 * Opens the signed-in person's on-device database, creates the repositories, schedules sync and
 * owns the query cache. Everything below this provider belongs to exactly one account: a
 * different user gets a different database file and a fresh cache.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { createExercisesRepository } from '@/features/exercises/repository';
import { createTargetsRepository } from '@/features/goals/repository';
import { createNutritionRepository } from '@/features/nutrition/repository';
import { createProfileRepository } from '@/features/profile/repository';
import { createMeasurementsRepository } from '@/features/progress/repository';
import { createWorkoutsRepository } from '@/features/workouts/repository';
import { createRepoContext, type RepoContext } from '@/services/data/context';
import { deleteLocalDatabase, openLocalDatabase } from '@/services/database/open';
import type { SqlDatabase } from '@/services/database/types';
import { createSyncEngine, type SyncEngine, type SyncStatus } from '@/services/sync/engine';
import { createSupabaseRemote } from '@/services/sync/supabase-remote';
import type { SyncTableName } from '@/services/sync/tables';
import { getSupabase } from '@/services/supabase/client';
import { DataUnavailableError } from '@/utils/errors';

export interface Repositories {
  profile: ReturnType<typeof createProfileRepository>;
  targets: ReturnType<typeof createTargetsRepository>;
  measurements: ReturnType<typeof createMeasurementsRepository>;
  exercises: ReturnType<typeof createExercisesRepository>;
  workouts: ReturnType<typeof createWorkoutsRepository>;
  nutrition: ReturnType<typeof createNutritionRepository>;
}

export interface DataContextValue {
  userId: string;
  mode: 'cloud' | 'local';
  db: SqlDatabase;
  ctx: RepoContext;
  repos: Repositories;
  /** Marks tables as changed locally: refreshes queries and schedules an upload. */
  changed(tables: readonly SyncTableName[]): void;
  /** Runs a sync now (no-op in local mode). */
  syncNow(): Promise<void>;
  /** Syncs one last time and returns how many local changes have still not reached the server. */
  finalSync(): Promise<number>;
  /**
   * Deletes this account's copy on the device once the data layer closes (after signing out or
   * deleting the account). Returns a function that cancels the request.
   */
  wipeOnClose(): () => void;
  engine: SyncEngine | null;
}

export function databaseNameFor(userId: string, mode: 'cloud' | 'local'): string {
  return mode === 'local' ? 'local' : `form-${userId.toLowerCase()}`;
}

/* ------------------------------ sync status ------------------------------ */

export interface SyncState {
  status: SyncStatus | 'syncing';
  lastSyncedAt: number | null;
  pending: number;
  rejected: number;
}

export const useSyncStore = create<SyncState & { patch(p: Partial<SyncState>): void }>((set) => ({
  status: 'idle',
  lastSyncedAt: null,
  pending: 0,
  rejected: 0,
  patch: (p) => set(p),
}));

/* ------------------------------ provider ------------------------------ */

const DataContext = createContext<DataContextValue | null>(null);

const UPLOAD_DEBOUNCE_MS = 2000;
const PERIODIC_SYNC_MS = 5 * 60 * 1000;

type OpenState = { status: 'opening' } | { status: 'ready'; value: DataContextValue } | { status: 'error'; error: Error };

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data is local; it is fresh until a write or a sync says otherwise.
        staleTime: Infinity,
        gcTime: 10 * 60 * 1000,
        retry: 1,
        refetchOnWindowFocus: false,
        networkMode: 'always',
      },
      mutations: { networkMode: 'always', retry: 0 },
    },
  });
}

export interface DataProviderProps {
  userId: string;
  mode: 'cloud' | 'local';
  children: ReactNode;
  /** Rendered while the database opens. */
  loading: ReactNode;
  /** Rendered when the database cannot be opened. */
  renderError: (error: Error, retry: () => void, reset: () => Promise<void>) => ReactNode;
}

export function DataProvider({ userId, mode, children, loading, renderError }: DataProviderProps) {
  const [state, setState] = useState<OpenState>({ status: 'opening' });
  const [attempt, setAttempt] = useState(0);
  const [queryClient] = useState(createQueryClient);
  const uploadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let disposed = false;
    let db: SqlDatabase | null = null;
    let engine: SyncEngine | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;
    let appStateSub: { remove(): void } | null = null;
    let wipe = false;
    const patchSync = useSyncStore.getState().patch;

    const invalidate = (tables: readonly SyncTableName[]) => {
      for (const table of new Set(tables)) void queryClient.invalidateQueries({ queryKey: [table] });
    };

    const refreshCounts = async () => {
      if (!engine) return;
      const [pending, rejectedList] = await Promise.all([engine.pendingCount(), engine.rejectedChanges()]);
      if (!disposed) patchSync({ pending, rejected: rejectedList.length });
    };

    const runSync = async () => {
      if (!engine || disposed) return;
      patchSync({ status: 'syncing' });
      try {
        const report = await engine.sync();
        if (disposed) return;
        if (report.status === 'auth_required') {
          // The access token may simply have expired while offline; a refresh fixes that. A revoked
          // session makes Supabase sign out, which unmounts this provider.
          await getSupabase()?.auth.refreshSession().catch(() => undefined);
        }
        patchSync({ status: report.status, lastSyncedAt: report.status === 'synced' ? Date.now() : useSyncStore.getState().lastSyncedAt });
      } catch {
        if (!disposed) patchSync({ status: 'error' });
      }
      await refreshCounts().catch(() => undefined);
    };

    (async () => {
      db = await openLocalDatabase(databaseNameFor(userId, mode));
      if (disposed) {
        await db.close();
        return;
      }
      const ctx = createRepoContext(db, userId);
      const repos: Repositories = {
        profile: createProfileRepository(ctx),
        targets: createTargetsRepository(ctx),
        measurements: createMeasurementsRepository(ctx),
        exercises: createExercisesRepository(ctx),
        workouts: createWorkoutsRepository(ctx),
        nutrition: createNutritionRepository(ctx),
      };
      const sb = mode === 'cloud' ? getSupabase() : null;
      if (sb) engine = createSyncEngine({ db, remote: createSupabaseRemote(sb), userId, onTablesChanged: invalidate });

      if (mode === 'local') {
        await repos.profile.ensureLocal();
      } else {
        // First launch on this device: the profile comes from the server.
        const existing = await repos.profile.get();
        if (!existing) {
          await runSync();
          if (!(await repos.profile.get())) throw new DataUnavailableError("We couldn't load your profile. Check your connection and try again.");
        } else {
          void runSync();
        }
      }

      const value: DataContextValue = {
        userId,
        mode,
        db,
        ctx,
        repos,
        engine,
        changed(tables) {
          invalidate(tables);
          if (!engine) return;
          patchSync({ pending: useSyncStore.getState().pending + 1 });
          if (uploadTimer.current) clearTimeout(uploadTimer.current);
          uploadTimer.current = setTimeout(() => void runSync(), UPLOAD_DEBOUNCE_MS);
        },
        syncNow: runSync,
        async finalSync() {
          if (!engine) return 0;
          if (uploadTimer.current) clearTimeout(uploadTimer.current);
          await runSync();
          const [pending, rejected] = await Promise.all([engine.pendingCount(), engine.rejectedChanges()]);
          return pending + rejected.length;
        },
        wipeOnClose() {
          wipe = true;
          return () => {
            wipe = false;
          };
        },
      };

      if (engine) {
        interval = setInterval(() => {
          if (AppState.currentState === 'active') void runSync();
        }, PERIODIC_SYNC_MS);
        appStateSub = AppState.addEventListener('change', (next) => {
          if (next === 'active') void runSync();
          // Flush pending changes when leaving the app.
          if (next === 'background') void runSync();
        });
      }
      if (!disposed) setState({ status: 'ready', value });
    })().catch((error: unknown) => {
      if (!disposed) setState({ status: 'error', error: error instanceof Error ? error : new Error(String(error)) });
    });

    return () => {
      disposed = true;
      if (interval) clearInterval(interval);
      appStateSub?.remove();
      if (uploadTimer.current) clearTimeout(uploadTimer.current);
      queryClient.clear();
      useSyncStore.getState().patch({ status: 'idle', pending: 0, rejected: 0, lastSyncedAt: null });
      const closing = db?.close() ?? Promise.resolve();
      if (wipe) {
        // Signed out on purpose: don't leave this account's data on the device.
        void closing.catch(() => undefined).then(() => deleteLocalDatabase(databaseNameFor(userId, mode)).catch(() => undefined));
      } else {
        void closing;
      }
    };
  }, [userId, mode, attempt, queryClient]);

  if (state.status === 'opening') return loading;
  if (state.status === 'error') {
    return renderError(
      state.error,
      () => {
        setState({ status: 'opening' });
        setAttempt((a) => a + 1);
      },
      async () => {
        await deleteLocalDatabase(databaseNameFor(userId, mode));
        setState({ status: 'opening' });
        setAttempt((a) => a + 1);
      },
    );
  }
  return (
    <DataContext value={state.value}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DataContext>
  );
}

export function useData(): DataContextValue {
  const value = use(DataContext);
  if (!value) throw new Error('useData must be used inside <DataProvider>.');
  return value;
}

export function useRepos(): Repositories {
  return useData().repos;
}
