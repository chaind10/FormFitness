import {
  goalSummary,
  nextSetKind,
  positionLabel,
  previousSummary,
  SET_KIND_CYCLE,
  SET_KIND_LABELS,
  setKind,
  setKindPatch,
  shortSet,
  topSet,
  upNextList,
} from '@/features/workouts/active/focus';
import { emptySet, type SetTarget, type WorkoutSet } from '@/features/workouts/types';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

const pending = (extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ ...emptySet(`p-${Math.random()}`, 'working'), ...extra });

function target(extra: Partial<SetTarget> = {}): SetTarget {
  return { setType: 'working', repsMin: 8, repsMax: 8, weightKg: null, durationSeconds: null, distanceM: null, ...extra };
}

describe('set kinds', () => {
  it('reads the kind from the set type and the failure flag', () => {
    expect(setKind({ setType: 'working', toFailure: false })).toBe('normal');
    expect(setKind({ setType: 'working', toFailure: true })).toBe('failure');
    expect(setKind({ setType: 'warmup', toFailure: true })).toBe('warmup');
    expect(setKind({ setType: 'drop', toFailure: false })).toBe('drop');
    expect(setKind({ setType: 'backoff', toFailure: false })).toBe('backoff');
    expect(setKind({ setType: 'amrap', toFailure: false })).toBe('amrap');
  });

  it('steps through the legend in order and wraps round', () => {
    expect(SET_KIND_CYCLE.map((k) => SET_KIND_LABELS[k]).join(' / ')).toBe('Normal / Drop / Failure / Warmup');
    let set: Pick<WorkoutSet, 'setType' | 'toFailure' | 'dropSegments'> = { setType: 'working', toFailure: false, dropSegments: [] };
    const seen: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const next = nextSetKind(set);
      seen.push(next);
      set = { ...set, ...setKindPatch(next, set) };
      expect(setKind(set)).toBe(next);
    }
    expect(seen).toEqual(['drop', 'failure', 'warmup', 'normal', 'drop']);
  });

  it('sends kinds outside the cycle back to normal', () => {
    expect(nextSetKind({ setType: 'backoff', toFailure: false })).toBe('normal');
    expect(nextSetKind({ setType: 'amrap', toFailure: false })).toBe('normal');
  });

  it('keeps drop segments only on drop sets', () => {
    const segments = [{ weightKg: 40, reps: 6 }];
    expect(setKindPatch('drop', { dropSegments: segments }).dropSegments).toBe(segments);
    for (const kind of ['normal', 'failure', 'warmup'] as const) expect(setKindPatch(kind, { dropSegments: segments }).dropSegments).toEqual([]);
    expect(setKindPatch('failure', { dropSegments: [] })).toEqual({ setType: 'working', toFailure: true, dropSegments: [] });
  });
});

describe('previous best set', () => {
  it('takes the heaviest finished working set, then the most reps, ignoring warm-ups', () => {
    const sets = [doneSet(100, 3, { setType: 'warmup' }), doneSet(70, 8), doneSet(72.5, 6), doneSet(72.5, 7), pending({ weightKg: 200, reps: 1 })];
    expect(topSet(sets, 'weight_reps')).toBe(sets[3]);
    expect(previousSummary(sets, 'weight_reps', 'metric')).toBe('72.5 kg × 7');
    expect(previousSummary(sets, 'weight_reps', 'imperial')).toBe('159.8 lb × 7');
  });

  it('prefers less assistance on assisted exercises', () => {
    const sets = [doneSet(30, 8), doneSet(20, 6)];
    expect(previousSummary(sets, 'assisted_bodyweight', 'metric')).toBe('−20 kg × 6');
  });

  it('describes every kind of tracking briefly', () => {
    expect(shortSet(doneSet(null, 12), 'bodyweight_reps', 'metric')).toBe('12 reps');
    expect(shortSet(doneSet(null, 1), 'bodyweight_reps', 'metric')).toBe('1 rep');
    expect(shortSet(doneSet(10, 6), 'weighted_bodyweight', 'metric')).toBe('+10 kg × 6');
    expect(shortSet(doneSet(null, 6), 'weighted_bodyweight', 'metric')).toBe('6 reps');
    expect(shortSet(doneSet(null, null, { durationSeconds: 75 }), 'duration', 'metric')).toBe('01:15');
    expect(shortSet(doneSet(24, null, { durationSeconds: 40 }), 'weight_duration', 'metric')).toBe('24 kg · 00:40');
    expect(shortSet(doneSet(null, null, { distanceM: 5000, durationSeconds: 1500 }), 'distance_duration', 'metric')).toMatch(/^5(\.0)? km · 25:00$/);
    expect(shortSet(doneSet(null, null), 'distance_duration', 'metric')).toBe('—');
  });

  it('is empty without finished working sets', () => {
    expect(previousSummary([], 'weight_reps', 'metric')).toBeNull();
    expect(previousSummary([doneSet(20, 10, { setType: 'warmup' }), pending({ weightKg: 60, reps: 8 })], 'weight_reps', 'metric')).toBeNull();
  });
});

describe('goal', () => {
  const bench = (sets: WorkoutSet[], targets: SetTarget[] = []) => sessionExercise('barbell-bench-press', sets, { targets });

  it('uses today’s suggestion times the working sets, as in the designs', () => {
    const exercise = bench([pending({ setType: 'warmup' }), pending(), pending(), pending()]);
    expect(goalSummary(exercise, { weightKg: 72.5, reps: 8, reason: 'increase_weight' }, 'metric')).toBe('72.5 kg × 8 × 3');
  });

  it('falls back to the routine target, with a rep range', () => {
    const exercise = bench([pending(), pending()], [target({ weightKg: 60, repsMin: 8, repsMax: 12 })]);
    expect(goalSummary(exercise, null, 'metric')).toBe('60 kg × 8–12 × 2');
    expect(goalSummary(bench([pending()], [target({ repsMin: 5, repsMax: 5 })]), null, 'metric')).toBe('5 reps × 1');
  });

  it('skips warm-up targets when choosing the target', () => {
    const exercise = bench([pending({ setType: 'warmup' }), pending()], [target({ setType: 'warmup', weightKg: 20, repsMin: 12, repsMax: 12 }), target({ weightKg: 80, repsMin: 5, repsMax: 5 })]);
    expect(goalSummary(exercise, null, 'metric')).toBe('80 kg × 5 × 1');
  });

  it('handles body-weight, timed and distance exercises', () => {
    expect(goalSummary(sessionExercise('push-up', [pending(), pending()]), { weightKg: null, reps: 15, reason: 'increase_reps' }, 'metric')).toBe('15 reps × 2');
    expect(goalSummary(sessionExercise('weighted-pull-up', [pending()]), { weightKg: 10, reps: 6, reason: 'repeat' }, 'metric')).toBe('+10 kg × 6 × 1');
    expect(goalSummary(sessionExercise('assisted-pull-up', [pending()], { targets: [target({ weightKg: 25, repsMin: 6, repsMax: 10 })] }), null, 'metric')).toBe('−25 kg × 6–10 × 1');
    expect(goalSummary(sessionExercise('plank', [pending(), pending(), pending()], { targets: [target({ repsMin: null, repsMax: null, durationSeconds: 45 })] }), null, 'metric')).toBe('00:45 × 3');
    expect(goalSummary(sessionExercise('running', [pending()], { targets: [target({ repsMin: null, repsMax: null, distanceM: 5000 })] }), null, 'metric')).toMatch(/^5(\.0)? km × 1$/);
  });

  it('is empty when there is nothing to aim for', () => {
    expect(goalSummary(bench([]), { weightKg: 60, reps: 8, reason: 'repeat' }, 'metric')).toBeNull();
    expect(goalSummary(bench([pending({ setType: 'warmup' })], [target()]), null, 'metric')).toBeNull();
    expect(goalSummary(bench([pending()]), null, 'metric')).toBeNull();
    expect(goalSummary(bench([pending()], [target({ repsMin: null, repsMax: null })]), null, 'metric')).toBeNull();
  });
});

describe('up next', () => {
  it('lists the other unfinished exercises from the focused one onwards, wrapping round', () => {
    const a = sessionExercise('barbell-bench-press', [doneSet(60, 8)]);
    const b = sessionExercise('pull-up', [pending(), pending()]);
    const c = sessionExercise('push-up', [doneSet(null, 10), pending()]);
    const d = sessionExercise('plank', [pending()], { skipped: true });
    const e = sessionExercise('dip', [pending()]);
    const s = session([a, b, c, d, e]);
    expect(upNextList(s, 2).map((x) => [x.exercise.id, x.setsLeft, x.index])).toEqual([
      [e.id, 1, 4],
      [b.id, 2, 1],
    ]);
    expect(upNextList(s, 0).map((x) => x.exercise.id)).toEqual([b.id, c.id, e.id]);
  });

  it('is empty for a single exercise or when everything else is done', () => {
    expect(upNextList(session([sessionExercise('pull-up', [pending()])]), 0)).toEqual([]);
    expect(upNextList(session([]), 0)).toEqual([]);
    expect(upNextList(session([sessionExercise('pull-up', [pending()]), sessionExercise('dip', [doneSet(null, 8)])]), 0)).toEqual([]);
  });
});

describe('position label', () => {
  it('pads to two digits and stays in range', () => {
    expect(positionLabel(1, 6)).toBe('02 / 06');
    expect(positionLabel(0, 12)).toBe('01 / 12');
    expect(positionLabel(9, 6)).toBe('06 / 06');
    expect(positionLabel(-3, 6)).toBe('01 / 06');
    expect(positionLabel(0, 0)).toBe('00 / 00');
  });
});
