import { createActiveWorkoutStore, parseExtras, PERSIST_DELAY_MS, UNDO_LIMIT, type ActiveWorkoutDeps } from '@/features/workouts/active/store';
import { addExercise, completeSet, createEmptySession, renameSession, SessionError, updateSet } from '@/features/workouts/logic/session';
import type { WorkoutSession } from '@/features/workouts/types';

import { seqId, snapshot } from '../../helpers/factories';

const START = Date.parse('2026-12-16T09:00:00.000Z');

function activeSession(): WorkoutSession {
  const empty = createEmptySession({ id: seqId(), name: 'Push day', nowIso: new Date(START).toISOString(), bodyweightKg: null });
  return addExercise(empty, snapshot('barbell-bench-press'), { nowIso: new Date(START).toISOString(), createId: seqId, setCount: 2 });
}

function setup(overrides: Partial<ActiveWorkoutDeps> = {}) {
  let clock = START;
  const saved: { active: (WorkoutSession | null)[]; extras: unknown[]; completed: WorkoutSession[] } = { active: [], extras: [], completed: [] };
  const repo = {
    loadActiveSession: jest.fn(async (): Promise<WorkoutSession | null> => null),
    saveActiveSession: jest.fn(async (s: WorkoutSession | null) => {
      saved.active.push(s);
    }),
    loadActiveExtras: jest.fn(async (): Promise<unknown> => null),
    saveActiveExtras: jest.fn(async (e: unknown) => {
      saved.extras.push(e);
    }),
    saveCompletedSession: jest.fn(async (s: WorkoutSession) => {
      saved.completed.push(s);
      return s;
    }),
  };
  const scheduleRestEnd = jest.fn(async () => `note-${seqId()}`);
  const cancelScheduled = jest.fn(async () => undefined);
  const onPersistError = jest.fn();
  const store = createActiveWorkoutStore({ repo, now: () => clock, scheduleRestEnd, cancelScheduled, onPersistError, ...overrides });
  return {
    store,
    repo,
    saved,
    scheduleRestEnd,
    cancelScheduled,
    onPersistError,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const lastActive = (saved: { active: (WorkoutSession | null)[] }) => saved.active[saved.active.length - 1];

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('starting and saving', () => {
  it('saves shortly after a change, in one write for a burst of changes', async () => {
    const { store, repo, saved } = setup();
    expect(store.getState().start(activeSession())).toEqual({ ok: true });
    store.getState().apply('Rename', (s, now) => renameSession(s, 'A', now));
    store.getState().apply('Rename', (s, now) => renameSession(s, 'B', now));
    expect(repo.saveActiveSession).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(PERSIST_DELAY_MS);
    expect(repo.saveActiveSession).toHaveBeenCalledTimes(1);
    expect(lastActive(saved)?.name).toBe('B');
    expect(saved.extras[0]).toMatchObject({ v: 1, sessionId: store.getState().session!.id });
  });

  it('writes at once when flushed (the app going to the background)', async () => {
    const { store, saved } = setup();
    store.getState().start(activeSession());
    await store.getState().flush();
    expect(saved.active).toHaveLength(1);
    await store.getState().flush();
    expect(saved.active).toHaveLength(1);
  });

  it('refuses a second workout and one that has already ended', () => {
    const { store } = setup();
    expect(store.getState().start(activeSession())).toEqual({ ok: true });
    expect(store.getState().start(activeSession())).toEqual({ ok: false, message: 'Finish or discard your current workout first.' });
    const other = setup();
    expect(other.store.getState().start({ ...activeSession(), status: 'completed' })).toMatchObject({ ok: false });
  });

  it('reports a failed save and keeps the workout in memory', async () => {
    const failure = new Error('disk full');
    const { store, onPersistError } = setup();
    const repoFailing = setup({
      repo: {
        loadActiveSession: async () => null,
        saveActiveSession: async () => {
          throw failure;
        },
        loadActiveExtras: async () => null,
        saveActiveExtras: async () => undefined,
        saveCompletedSession: async (s) => s,
      },
    });
    repoFailing.store.getState().start(activeSession());
    await repoFailing.store.getState().flush();
    expect(repoFailing.onPersistError).toHaveBeenCalledWith(failure);
    expect(repoFailing.store.getState().session).not.toBeNull();
    expect(onPersistError).not.toHaveBeenCalled();
    expect(store.getState().session).toBeNull();
  });
});

describe('changes and undo', () => {
  it('returns friendly messages instead of throwing', () => {
    const { store } = setup();
    expect(store.getState().apply(null, (s) => s)).toEqual({ ok: false, message: 'There is no workout in progress.' });
    store.getState().start(activeSession());
    const exercise = store.getState().session!.exercises[0]!;
    const set = exercise.sets[0]!;
    expect(store.getState().apply('Complete', (s, now) => completeSet(s, exercise.id, set.id, now))).toEqual({
      ok: false,
      message: 'Enter the weight for this set.',
    });
    expect(
      store.getState().apply(null, () => {
        throw new Error('SQLITE_BUSY: database is locked');
      }),
    ).toEqual({ ok: false, message: 'Something went wrong. Your workout is still saved on this device.' });
  });

  it('undoes labelled changes in reverse order and keeps the history bounded', () => {
    const { store } = setup();
    store.getState().start(activeSession());
    for (let i = 0; i < UNDO_LIMIT + 5; i++) store.getState().apply(`Rename ${i}`, (s, now) => renameSession(s, `Name ${i}`, now));
    expect(store.getState().undo).toHaveLength(UNDO_LIMIT);
    expect(store.getState().undoLast()).toBe(`Rename ${UNDO_LIMIT + 4}`);
    expect(store.getState().session?.name).toBe(`Name ${UNDO_LIMIT + 3}`);
  });

  it('does not record a change that changed nothing, or one without a label', () => {
    const { store } = setup();
    store.getState().start(activeSession());
    store.getState().apply('Nothing', (s) => s);
    store.getState().apply(null, (s, now) => renameSession(s, 'Quiet', now));
    expect(store.getState().undo).toEqual([]);
    expect(store.getState().undoLast()).toBeNull();
  });

  it('keeps the focused exercise in range', () => {
    const { store } = setup();
    store.getState().start(activeSession());
    store.getState().setFocus(99);
    expect(store.getState().focusIndex).toBe(0);
    store.getState().setFocus(-3);
    expect(store.getState().focusIndex).toBe(0);
    store.getState().setFocus(Number.NaN);
    expect(store.getState().focusIndex).toBe(0);
  });
});

describe('rest timer', () => {
  it('schedules a notification and cancels it when the rest changes', async () => {
    const { store, scheduleRestEnd, cancelScheduled } = setup();
    store.getState().start(activeSession());
    store.getState().startRest(90, null, 'Bench press');
    await Promise.resolve();
    await Promise.resolve();
    expect(scheduleRestEnd).toHaveBeenCalledWith(START + 90_000, 'Bench press');
    const id = store.getState().rest.notificationId;
    expect(id).toMatch(/^note-/);
    store.getState().skipRest();
    expect(cancelScheduled).toHaveBeenCalledWith(id);
    expect(store.getState().rest.timer.status).toBe('idle');
  });

  it('cancels a notification that arrives after its rest was replaced', async () => {
    let release: (id: string) => void = () => undefined;
    const scheduleRestEnd = jest.fn(() => new Promise<string | null>((resolve) => (release = resolve)));
    const { store, cancelScheduled } = setup({ scheduleRestEnd });
    store.getState().start(activeSession());
    store.getState().startRest(60, null, null);
    const slow = release;
    store.getState().skipRest();
    slow('late-id');
    await Promise.resolve();
    await Promise.resolve();
    expect(cancelScheduled).toHaveBeenCalledWith('late-id');
    expect(store.getState().rest.notificationId).toBeNull();
  });

  it('finishes on time even across a long background', () => {
    const { store, advance } = setup();
    store.getState().start(activeSession());
    store.getState().startRest(60, null, null);
    advance(30_000);
    expect(store.getState().tickRest()).toBe(false);
    advance(10 * 60_000);
    expect(store.getState().tickRest()).toBe(true);
    expect(store.getState().rest.timer.status).toBe('finished');
  });

  it('ignores rests when no workout is active and clamps negative times', () => {
    const { store } = setup();
    store.getState().startRest(60, null, null);
    expect(store.getState().rest.timer.status).toBe('idle');
    store.getState().start(activeSession());
    store.getState().startRest(-30, null, null);
    expect(store.getState().rest.timer.status).toBe('finished');
  });
});

describe('restoring after a restart', () => {
  it('restores the workout, the rest timer and the focused exercise', async () => {
    const session = activeSession();
    const { store } = setup({
      repo: {
        loadActiveSession: async () => session,
        loadActiveExtras: async () => ({
          v: 1,
          sessionId: session.id,
          rest: { timer: { status: 'running', durationMs: 60_000, startedAt: START - 120_000, endsAt: START - 60_000 }, exerciseId: null, notificationId: 'n1' },
          focusIndex: 7,
        }),
        saveActiveSession: async () => undefined,
        saveActiveExtras: async () => undefined,
        saveCompletedSession: async (s) => s,
      },
    });
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({ ready: true, session: { id: session.id }, focusIndex: 0 });
    expect(store.getState().rest.timer.status).toBe('finished');
  });

  it('ignores extras for another workout or in an unexpected shape', () => {
    expect(parseExtras(null, 's1')).toBeNull();
    expect(parseExtras('junk', 's1')).toBeNull();
    expect(parseExtras({ v: 2, sessionId: 's1', rest: { timer: { status: 'idle', durationMs: 1 } } }, 's1')).toBeNull();
    expect(parseExtras({ v: 1, sessionId: 's2', rest: { timer: { status: 'idle', durationMs: 1 } } }, 's1')).toBeNull();
    expect(parseExtras({ v: 1, sessionId: 's1', rest: { timer: { status: 'running', durationMs: 1 } } }, 's1')).toBeNull();
    expect(parseExtras({ v: 1, sessionId: 's1', rest: { timer: { status: 'paused', durationMs: 1, remainingMs: Number.NaN } } }, 's1')).toBeNull();
    expect(parseExtras({ v: 1, sessionId: 's1', rest: { timer: { status: 'exploded', durationMs: 1 } } }, 's1')).toBeNull();
    expect(parseExtras({ v: 1, sessionId: 's1', rest: { timer: { status: 'idle', durationMs: 1 }, exerciseId: 5, notificationId: {} }, focusIndex: -2 }, 's1')).toEqual({
      v: 1,
      sessionId: 's1',
      rest: { timer: { status: 'idle', durationMs: 1 }, exerciseId: null, notificationId: null },
      focusIndex: 0,
    });
  });

  it('starts empty, and says so, when the saved workout can’t be read', async () => {
    const failure = new Error('corrupt');
    const { store, onPersistError } = setup({
      repo: {
        loadActiveSession: async () => {
          throw failure;
        },
        loadActiveExtras: async () => null,
        saveActiveSession: async () => undefined,
        saveActiveExtras: async () => undefined,
        saveCompletedSession: async (s) => s,
      },
    });
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({ ready: true, session: null });
    expect(onPersistError).toHaveBeenCalledWith(failure);
  });
});

describe('finishing and discarding', () => {
  function withCompletedSet() {
    const ctx = setup();
    ctx.store.getState().start(activeSession());
    const exercise = ctx.store.getState().session!.exercises[0]!;
    const set = exercise.sets[0]!;
    ctx.store.getState().apply('Set', (s, now) => completeSet(updateSet(s, exercise.id, set.id, { weightKg: 60, reps: 8 }, now), exercise.id, set.id, now));
    return { ...ctx, exercise };
  }

  it('saves the finished workout and clears everything', async () => {
    const { store, saved, advance } = withCompletedSet();
    advance(45 * 60_000);
    const result = await store.getState().finish({ pendingMode: 'discard', notes: '  Good  ', rating: 4 });
    expect(result).toMatchObject({ status: 'completed', notes: 'Good', rating: 4 });
    expect(saved.completed).toHaveLength(1);
    expect(store.getState()).toMatchObject({ session: null, undo: [], focusIndex: 0 });
  });

  it('writes the latest change first, so a failed finish loses nothing', async () => {
    const ctx = withCompletedSet();
    ctx.repo.saveCompletedSession.mockRejectedValueOnce(new Error('disk full'));
    ctx.store.getState().apply('Rename', (s, now) => renameSession(s, 'Latest', now));
    await expect(ctx.store.getState().finish({ pendingMode: 'discard' })).rejects.toThrow('disk full');
    expect(lastActive(ctx.saved)?.name).toBe('Latest');
    expect(ctx.store.getState().session?.name).toBe('Latest');
    // Still usable afterwards.
    expect(ctx.store.getState().apply(null, (s, now) => renameSession(s, 'Again', now))).toEqual({ ok: true });
  });

  it('refuses changes while finishing, so a late write can’t bring the workout back', async () => {
    const ctx = withCompletedSet();
    let release: () => void = () => undefined;
    ctx.repo.saveCompletedSession.mockImplementationOnce(
      (s: WorkoutSession) =>
        new Promise((resolve) => {
          release = () => resolve(s);
        }),
    );
    const finishing = ctx.store.getState().finish({ pendingMode: 'discard' });
    await jest.advanceTimersByTimeAsync(0);
    expect(ctx.store.getState().apply('Rename', (s, now) => renameSession(s, 'Too late', now))).toEqual({ ok: false, message: 'Your workout is being saved.' });
    expect(ctx.store.getState().start(activeSession())).toMatchObject({ ok: false });
    await expect(ctx.store.getState().finish({ pendingMode: 'discard' })).rejects.toBeInstanceOf(SessionError);
    ctx.store.getState().startRest(60, null, null);
    await jest.advanceTimersByTimeAsync(PERSIST_DELAY_MS * 2);
    const writesBefore = ctx.saved.active.length;
    release();
    await finishing;
    await jest.advanceTimersByTimeAsync(PERSIST_DELAY_MS * 2);
    expect(ctx.saved.active.length).toBe(writesBefore);
    expect(ctx.saved.active.every((s) => s === null || s.name !== 'Too late')).toBe(true);
    expect(ctx.store.getState().session).toBeNull();
  });

  it('will not save a workout without a completed set', async () => {
    const { store, saved } = setup();
    store.getState().start(activeSession());
    await expect(store.getState().finish({ pendingMode: 'complete_valid' })).rejects.toThrow('Complete at least one set');
    expect(saved.completed).toHaveLength(0);
    expect(store.getState().session).not.toBeNull();
  });

  it('discards without keeping the workout anywhere', async () => {
    const { store, saved, cancelScheduled } = withCompletedSet();
    store.getState().startRest(60, null, null);
    await Promise.resolve();
    await Promise.resolve();
    const note = store.getState().rest.notificationId;
    await store.getState().discard();
    expect(lastActive(saved)).toBeNull();
    expect(saved.completed).toHaveLength(0);
    expect(store.getState().session).toBeNull();
    expect(cancelScheduled).toHaveBeenCalledWith(note);
  });
});
