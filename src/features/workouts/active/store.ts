/**
 * The workout in progress. A vanilla Zustand store wrapping the pure session operations in
 * logic/session.ts, with:
 * - persistence to the on-device database after every change (debounced, written in order), so a
 *   crash or a killed app never loses more than a fraction of a second;
 * - an undo history of recent changes;
 * - a rest timer based on timestamps, with an optional system notification for when the app is
 *   in the background.
 *
 * Dependencies are injected so the store can be tested without a device.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  adjustRestTimer,
  createRestTimer,
  isRestTimerActive,
  pauseRestTimer,
  resumeRestTimer,
  skipRestTimer,
  startRestTimer,
  tickRestTimer,
  type RestTimerState,
} from '@/features/workouts/logic/rest-timer';
import { finishSession, SessionError } from '@/features/workouts/logic/session';
import type { WorkoutSession } from '@/features/workouts/types';

export const UNDO_LIMIT = 30;
export const PERSIST_DELAY_MS = 300;
export const DEFAULT_REST_SECONDS = 120;

export interface RestState {
  timer: RestTimerState;
  /** Session exercise the rest follows, for "Up next" and the indicator. */
  exerciseId: string | null;
  notificationId: string | null;
}

export interface UndoEntry {
  label: string;
  session: WorkoutSession;
}

export type ApplyResult = { ok: true } | { ok: false; message: string };

export interface ActiveWorkoutState {
  ready: boolean;
  session: WorkoutSession | null;
  rest: RestState;
  undo: UndoEntry[];
  /** Index of the exercise in view on the workout screen. */
  focusIndex: number;
}

export interface ActiveWorkoutActions {
  hydrate(): Promise<void>;
  /** Starts a workout unless one is already active. */
  start(session: WorkoutSession): ApplyResult;
  /**
   * Applies a pure session operation. With a label, the previous state can be restored with
   * undo. Domain errors are returned as a friendly message instead of thrown.
   */
  apply(label: string | null, op: (session: WorkoutSession, nowIso: string) => WorkoutSession): ApplyResult;
  undoLast(): string | null;
  setFocus(index: number): void;
  startRest(seconds: number, exerciseId: string | null, nextLabel: string | null): void;
  pauseRest(): void;
  resumeRest(): void;
  skipRest(): void;
  adjustRest(deltaSeconds: number): void;
  /** Moves a finished rest timer to its finished state; returns true when it just finished. */
  tickRest(): boolean;
  finish(params: { pendingMode: 'discard' | 'complete_valid'; notes?: string | null; rating?: number | null }): Promise<WorkoutSession>;
  discard(): Promise<void>;
  /** Writes any pending change now (call when the app goes to the background). */
  flush(): Promise<void>;
}

export type ActiveWorkoutStore = StoreApi<ActiveWorkoutState & ActiveWorkoutActions>;

export interface ActiveWorkoutDeps {
  repo: {
    loadActiveSession(): Promise<WorkoutSession | null>;
    saveActiveSession(session: WorkoutSession | null): Promise<void>;
    loadActiveExtras(): Promise<unknown>;
    saveActiveExtras(extras: unknown): Promise<void>;
    saveCompletedSession(session: WorkoutSession): Promise<WorkoutSession>;
  };
  now?: () => number;
  scheduleRestEnd?: (endsAt: number, nextLabel: string | null) => Promise<string | null>;
  cancelScheduled?: (id: string | null) => Promise<void>;
  /** Called when something fails to save, so the UI can warn. */
  onPersistError?: (error: unknown) => void;
}

interface PersistedExtras {
  v: 1;
  sessionId: string;
  rest: { timer: RestTimerState; exerciseId: string | null; notificationId: string | null };
  focusIndex: number;
}

const idleRest = (seconds = DEFAULT_REST_SECONDS): RestState => ({
  timer: createRestTimer(seconds * 1000),
  exerciseId: null,
  notificationId: null,
});

function isRestTimerState(value: unknown): value is RestTimerState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const num = (k: string) => typeof v[k] === 'number' && Number.isFinite(v[k]);
  switch (v.status) {
    case 'idle':
      return num('durationMs');
    case 'running':
      return num('durationMs') && num('startedAt') && num('endsAt');
    case 'paused':
      return num('durationMs') && num('remainingMs');
    case 'finished':
      return num('durationMs') && num('finishedAt');
    default:
      return false;
  }
}

/** Validates extras read from storage; anything unexpected falls back to defaults. */
export function parseExtras(value: unknown, sessionId: string): PersistedExtras | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<PersistedExtras>;
  if (v.v !== 1 || v.sessionId !== sessionId || !v.rest || !isRestTimerState(v.rest.timer)) return null;
  return {
    v: 1,
    sessionId,
    rest: {
      timer: v.rest.timer,
      exerciseId: typeof v.rest.exerciseId === 'string' ? v.rest.exerciseId : null,
      notificationId: typeof v.rest.notificationId === 'string' ? v.rest.notificationId : null,
    },
    focusIndex: typeof v.focusIndex === 'number' && Number.isInteger(v.focusIndex) && v.focusIndex >= 0 ? v.focusIndex : 0,
  };
}

function messageOf(error: unknown): string {
  if (error instanceof SessionError) return error.message;
  if (error instanceof Error && error.name === 'ValidationError') return error.message;
  return 'Something went wrong. Your workout is still saved on this device.';
}

export function createActiveWorkoutStore(deps: ActiveWorkoutDeps): ActiveWorkoutStore {
  const now = deps.now ?? (() => Date.now());
  const schedule = deps.scheduleRestEnd ?? (async () => null);
  const cancel = deps.cancelScheduled ?? (async () => undefined);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let chain: Promise<void> = Promise.resolve();
  /** Increments with every rest change so a late notification id from an old rest is cancelled. */
  let restVersion = 0;
  /**
   * True while a workout is being finished or discarded. Changes are refused then, and nothing is
   * written, so a late write can never bring back a workout that was just saved as completed.
   */
  let closing = false;

  const write = () => {
    dirty = false;
    const { session, rest, focusIndex } = store.getState();
    chain = chain
      .then(async () => {
        await deps.repo.saveActiveSession(session);
        if (session) {
          const extras: PersistedExtras = { v: 1, sessionId: session.id, rest, focusIndex };
          await deps.repo.saveActiveExtras(extras);
        }
      })
      .catch((e: unknown) => deps.onPersistError?.(e));
    return chain;
  };

  const persist = () => {
    if (closing) return;
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void write();
    }, PERSIST_DELAY_MS);
  };

  const stopPending = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    dirty = false;
  };

  const replaceRest = (next: RestState, nextLabel: string | null = null) => {
    const prev = store.getState().rest;
    const version = ++restVersion;
    if (prev.notificationId) void cancel(prev.notificationId);
    store.setState({ rest: { ...next, notificationId: null } });
    persist();
    if (next.timer.status === 'running') {
      const endsAt = next.timer.endsAt;
      void schedule(endsAt, nextLabel).then((id) => {
        if (!id) return;
        if (version !== restVersion) {
          void cancel(id);
          return;
        }
        store.setState((s) => ({ rest: { ...s.rest, notificationId: id } }));
        persist();
      });
    }
  };

  const clearAll = (session: WorkoutSession | null = null) => {
    const prev = store.getState().rest;
    restVersion += 1;
    if (prev.notificationId) void cancel(prev.notificationId);
    store.setState({ session, rest: idleRest(), undo: [], focusIndex: 0 });
  };

  const store = createStore<ActiveWorkoutState & ActiveWorkoutActions>()((set, get) => ({
    ready: false,
    session: null,
    rest: idleRest(),
    undo: [],
    focusIndex: 0,

    async hydrate() {
      try {
        const session = await deps.repo.loadActiveSession();
        if (!session) {
          set({ ready: true, session: null });
          return;
        }
        const extras = parseExtras(await deps.repo.loadActiveExtras(), session.id);
        const timerState = extras ? tickRestTimer(extras.rest.timer, now()) : createRestTimer(DEFAULT_REST_SECONDS * 1000);
        set({
          ready: true,
          session,
          rest: extras ? { ...extras.rest, timer: timerState } : idleRest(),
          focusIndex: Math.min(extras?.focusIndex ?? 0, Math.max(0, session.exercises.length - 1)),
          undo: [],
        });
      } catch (e) {
        deps.onPersistError?.(e);
        set({ ready: true, session: null });
      }
    },

    start(session) {
      if (closing || get().session) return { ok: false, message: 'Finish or discard your current workout first.' };
      if (session.status !== 'active') return { ok: false, message: 'This workout has already ended.' };
      clearAll(session);
      persist();
      return { ok: true };
    },

    apply(label, op) {
      const current = get().session;
      if (!current) return { ok: false, message: 'There is no workout in progress.' };
      if (closing) return { ok: false, message: 'Your workout is being saved.' };
      try {
        const next = op(current, new Date(now()).toISOString());
        if (next === current) return { ok: true };
        const undo = label ? [...get().undo, { label, session: current }].slice(-UNDO_LIMIT) : get().undo;
        const focusIndex = Math.min(get().focusIndex, Math.max(0, next.exercises.length - 1));
        set({ session: next, undo, focusIndex });
        persist();
        return { ok: true };
      } catch (e) {
        return { ok: false, message: messageOf(e) };
      }
    },

    undoLast() {
      const { undo, session } = get();
      const last = undo[undo.length - 1];
      if (!last || !session || closing) return null;
      const focusIndex = Math.min(get().focusIndex, Math.max(0, last.session.exercises.length - 1));
      set({ session: last.session, undo: undo.slice(0, -1), focusIndex });
      persist();
      return last.label;
    },

    setFocus(index) {
      const session = get().session;
      if (!session || !Number.isInteger(index)) return;
      const clamped = Math.min(Math.max(0, index), Math.max(0, session.exercises.length - 1));
      if (clamped === get().focusIndex) return;
      set({ focusIndex: clamped });
      persist();
    },

    startRest(seconds, exerciseId, nextLabel) {
      if (!get().session) return;
      const timerState = startRestTimer(get().rest.timer, now(), Math.max(0, seconds) * 1000);
      replaceRest({ timer: timerState, exerciseId, notificationId: null }, nextLabel);
    },

    pauseRest() {
      const r = get().rest;
      if (r.timer.status !== 'running') return;
      replaceRest({ ...r, timer: pauseRestTimer(r.timer, now()) });
    },

    resumeRest() {
      const r = get().rest;
      if (r.timer.status !== 'paused') return;
      replaceRest({ ...r, timer: resumeRestTimer(r.timer, now()) });
    },

    skipRest() {
      const r = get().rest;
      if (!isRestTimerActive(r.timer) && r.timer.status !== 'finished') return;
      replaceRest({ ...r, timer: skipRestTimer(r.timer) });
    },

    adjustRest(deltaSeconds) {
      const r = get().rest;
      replaceRest({ ...r, timer: adjustRestTimer(r.timer, deltaSeconds * 1000, now()) });
    },

    tickRest() {
      const r = get().rest;
      const next = tickRestTimer(r.timer, now());
      if (next === r.timer) return false;
      set({ rest: { ...r, timer: next, notificationId: null } });
      persist();
      return next.status === 'finished';
    },

    async finish(params) {
      const current = get().session;
      if (!current) throw new SessionError('There is no workout in progress.', 'not_active');
      if (closing) throw new SessionError('Your workout is already being saved.', 'not_active');
      const finished = finishSession(current, { nowIso: new Date(now()).toISOString(), ...params });
      closing = true;
      try {
        // Write any change still waiting first: if saving the finished workout fails, the
        // workout in progress is up to date on the device and nothing is lost.
        if (timer) clearTimeout(timer);
        timer = null;
        if (dirty) await write();
        else await chain;
        const saved = await deps.repo.saveCompletedSession(finished);
        clearAll(null);
        return saved;
      } finally {
        closing = false;
      }
    },

    async discard() {
      // Discarded workouts are not kept anywhere.
      if (closing) return;
      closing = true;
      try {
        stopPending();
        await chain;
        await deps.repo.saveActiveSession(null);
        clearAll(null);
      } finally {
        closing = false;
      }
    },

    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (dirty) await write();
      else await chain;
    },
  }));

  return store;
}
