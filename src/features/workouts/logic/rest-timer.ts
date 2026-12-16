/**
 * Rest timer as a pure, timestamp-based state machine.
 *
 * The timer never counts with intervals: it stores the absolute end time and derives the
 * remaining time from the current clock, so it stays correct after the app is backgrounded,
 * suspended or restarted. A UI interval only triggers re-renders.
 */

export const MIN_REST_MS = 0;
export const MAX_REST_MS = 60 * 60 * 1000;

export type RestTimerState =
  | { status: 'idle'; durationMs: number }
  | { status: 'running'; durationMs: number; startedAt: number; endsAt: number }
  | { status: 'paused'; durationMs: number; remainingMs: number }
  | { status: 'finished'; durationMs: number; finishedAt: number };

function clampDuration(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.min(MAX_REST_MS, Math.max(MIN_REST_MS, Math.round(ms)));
}

export function createRestTimer(durationMs: number): RestTimerState {
  return { status: 'idle', durationMs: clampDuration(durationMs) };
}

export function startRestTimer(state: RestTimerState, now: number, durationMs?: number): RestTimerState {
  const duration = clampDuration(durationMs ?? state.durationMs);
  if (duration === 0) return { status: 'finished', durationMs: 0, finishedAt: now };
  return { status: 'running', durationMs: duration, startedAt: now, endsAt: now + duration };
}

export function remainingMs(state: RestTimerState, now: number): number {
  switch (state.status) {
    case 'idle':
      return state.durationMs;
    case 'running':
      return Math.max(0, state.endsAt - now);
    case 'paused':
      return state.remainingMs;
    case 'finished':
      return 0;
  }
}

/** Moves a running timer to `finished` once its end time has passed. */
export function tickRestTimer(state: RestTimerState, now: number): RestTimerState {
  if (state.status === 'running' && now >= state.endsAt) {
    return { status: 'finished', durationMs: state.durationMs, finishedAt: state.endsAt };
  }
  return state;
}

export function pauseRestTimer(state: RestTimerState, now: number): RestTimerState {
  const ticked = tickRestTimer(state, now);
  if (ticked.status !== 'running') return ticked;
  return { status: 'paused', durationMs: ticked.durationMs, remainingMs: Math.max(0, ticked.endsAt - now) };
}

export function resumeRestTimer(state: RestTimerState, now: number): RestTimerState {
  if (state.status !== 'paused') return state;
  if (state.remainingMs <= 0) return { status: 'finished', durationMs: state.durationMs, finishedAt: now };
  return {
    status: 'running',
    durationMs: state.durationMs,
    startedAt: now - (state.durationMs - state.remainingMs),
    endsAt: now + state.remainingMs,
  };
}

/** Ends the rest early ("Skip"/"End"). */
export function skipRestTimer(state: RestTimerState): RestTimerState {
  return { status: 'idle', durationMs: state.durationMs };
}

/** Adds or removes time (e.g. ±15 s). Running timers keep counting from the new end time. */
export function adjustRestTimer(state: RestTimerState, deltaMs: number, now: number): RestTimerState {
  if (!Number.isFinite(deltaMs) || deltaMs === 0) return state;
  switch (state.status) {
    case 'idle':
      return { status: 'idle', durationMs: clampDuration(state.durationMs + deltaMs) };
    case 'finished':
      return deltaMs > 0 ? startRestTimer(state, now, deltaMs) : state;
    case 'paused': {
      const remaining = Math.min(MAX_REST_MS, Math.max(0, state.remainingMs + deltaMs));
      if (remaining === 0) return { status: 'finished', durationMs: state.durationMs, finishedAt: now };
      return { status: 'paused', durationMs: clampDuration(state.durationMs + deltaMs), remainingMs: remaining };
    }
    case 'running': {
      const endsAt = Math.min(now + MAX_REST_MS, state.endsAt + deltaMs);
      if (endsAt <= now) return { status: 'finished', durationMs: state.durationMs, finishedAt: now };
      return { ...state, durationMs: clampDuration(state.durationMs + deltaMs), endsAt };
    }
  }
}

/** Fraction of the rest period that has elapsed, 0–1, for the countdown ring. */
export function restProgress(state: RestTimerState, now: number): number {
  if (state.status === 'finished') return 1;
  if (state.status === 'idle' || state.durationMs <= 0) return 0;
  const remaining = remainingMs(state, now);
  return Math.min(1, Math.max(0, 1 - remaining / state.durationMs));
}

export function isRestTimerActive(state: RestTimerState): boolean {
  return state.status === 'running' || state.status === 'paused';
}
