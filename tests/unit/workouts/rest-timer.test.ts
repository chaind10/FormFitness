import {
  adjustRestTimer,
  createRestTimer,
  isRestTimerActive,
  MAX_REST_MS,
  pauseRestTimer,
  remainingMs,
  restProgress,
  resumeRestTimer,
  skipRestTimer,
  startRestTimer,
  tickRestTimer,
} from '@/features/workouts/logic/rest-timer';

const T0 = 1_800_000_000_000;

describe('rest timer', () => {
  it('counts down from absolute timestamps', () => {
    const running = startRestTimer(createRestTimer(120_000), T0);
    expect(remainingMs(running, T0)).toBe(120_000);
    expect(remainingMs(running, T0 + 30_000)).toBe(90_000);
    expect(restProgress(running, T0 + 60_000)).toBeCloseTo(0.5);
  });

  it('stays accurate after the app was backgrounded for a long time', () => {
    const running = startRestTimer(createRestTimer(120_000), T0);
    // Simulates the JS thread being suspended for 10 minutes.
    const later = T0 + 10 * 60_000;
    expect(remainingMs(running, later)).toBe(0);
    expect(tickRestTimer(running, later)).toEqual({ status: 'finished', durationMs: 120_000, finishedAt: T0 + 120_000 });
  });

  it('pauses and resumes without losing time', () => {
    let s = startRestTimer(createRestTimer(90_000), T0);
    s = pauseRestTimer(s, T0 + 30_000);
    expect(s).toEqual({ status: 'paused', durationMs: 90_000, remainingMs: 60_000 });
    expect(remainingMs(s, T0 + 999_999)).toBe(60_000); // frozen while paused
    s = resumeRestTimer(s, T0 + 100_000);
    expect(remainingMs(s, T0 + 100_000)).toBe(60_000);
    expect(restProgress(s, T0 + 100_000)).toBeCloseTo(1 / 3);
  });

  it('pausing an expired timer finishes it', () => {
    const s = pauseRestTimer(startRestTimer(createRestTimer(10_000), T0), T0 + 20_000);
    expect(s.status).toBe('finished');
  });

  it('adjusts time in every state', () => {
    const idle = adjustRestTimer(createRestTimer(60_000), 15_000, T0);
    expect(idle).toEqual({ status: 'idle', durationMs: 75_000 });

    const running = adjustRestTimer(startRestTimer(createRestTimer(60_000), T0), 15_000, T0 + 10_000);
    expect(remainingMs(running, T0 + 10_000)).toBe(65_000);

    const shortened = adjustRestTimer(startRestTimer(createRestTimer(60_000), T0), -70_000, T0 + 10_000);
    expect(shortened.status).toBe('finished');

    const paused = adjustRestTimer(pauseRestTimer(startRestTimer(createRestTimer(60_000), T0), T0 + 10_000), -15_000, T0 + 20_000);
    expect(paused).toMatchObject({ status: 'paused', remainingMs: 35_000 });

    const finished = tickRestTimer(startRestTimer(createRestTimer(1000), T0), T0 + 5000);
    expect(adjustRestTimer(finished, 15_000, T0 + 6000).status).toBe('running');
    expect(adjustRestTimer(finished, -15_000, T0 + 6000)).toBe(finished);
  });

  it('clamps durations to safe bounds and ignores invalid input', () => {
    expect(createRestTimer(-5).durationMs).toBe(0);
    expect(createRestTimer(Number.NaN).durationMs).toBe(0);
    expect(createRestTimer(10 * MAX_REST_MS).durationMs).toBe(MAX_REST_MS);
    const s = createRestTimer(60_000);
    expect(adjustRestTimer(s, Number.NaN, T0)).toBe(s);
    expect(startRestTimer(s, T0, 0).status).toBe('finished');
  });

  it('skips back to idle with the same duration', () => {
    const s = skipRestTimer(startRestTimer(createRestTimer(60_000), T0));
    expect(s).toEqual({ status: 'idle', durationMs: 60_000 });
    expect(isRestTimerActive(s)).toBe(false);
  });

  it('only resumes paused timers', () => {
    const idle = createRestTimer(1000);
    expect(resumeRestTimer(idle, T0)).toBe(idle);
  });
});
