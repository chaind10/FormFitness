import {
  computeBests,
  detectPersonalRecords,
  estimateOneRepMax,
  setGroupShares,
  setVolumeKg,
  suggestProgression,
  summarizeSession,
} from '@/features/workouts/logic/performance';
import { emptySet } from '@/features/workouts/types';

import { doneSet, session, sessionExercise } from '../../helpers/factories';

describe('estimateOneRepMax', () => {
  it('uses Epley for 2–12 reps and the weight itself for a single', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 2);
  });

  it.each([
    [100, 0],
    [100, 13],
    [0, 5],
    [-10, 5],
    [null, 5],
    [100, null],
    [100, 2.5],
    [Number.NaN, 3],
  ])('returns null for %p × %p', (w, r) => {
    expect(estimateOneRepMax(w, r)).toBeNull();
  });
});

describe('setVolumeKg', () => {
  it('counts load × reps including drop segments', () => {
    const set = doneSet(100, 8, { setType: 'drop', dropSegments: [{ weightKg: 80, reps: 6 }, { weightKg: 60, reps: null }] });
    expect(setVolumeKg(set, 'weight_reps')).toBe(800 + 480);
  });

  it('ignores warm-ups, pending sets and non-load exercises', () => {
    expect(setVolumeKg(doneSet(60, 10, { setType: 'warmup' }), 'weight_reps')).toBe(0);
    expect(setVolumeKg({ ...emptySet('x'), weightKg: 100, reps: 5 }, 'weight_reps')).toBe(0);
    expect(setVolumeKg(doneSet(null, 12), 'bodyweight_reps')).toBe(0);
    expect(setVolumeKg(doneSet(20, 10), 'assisted_bodyweight')).toBe(0);
    expect(setVolumeKg(doneSet(20, 10), 'weighted_bodyweight')).toBe(200);
  });
});

describe('summarizeSession', () => {
  it('aggregates sets, reps, volume and muscle sets', () => {
    const s = session([
      sessionExercise('barbell-bench-press', [doneSet(40, 10, { setType: 'warmup' }), doneSet(80, 8), doneSet(80, 7)]),
      sessionExercise('pull-up', [doneSet(null, 10), doneSet(null, 8)]),
      sessionExercise('plank', [doneSet(null, null, { durationSeconds: 60 })]),
      sessionExercise('running', [doneSet(null, null, { durationSeconds: 1500, distanceM: 5000 })]),
      sessionExercise('lateral-raise', [doneSet(10, 12)], { skipped: true }),
    ]);
    const summary = summarizeSession(s);
    expect(summary.durationSeconds).toBe(3600);
    expect(summary.exercisesCompleted).toBe(4);
    expect(summary.completedSets).toBe(7);
    expect(summary.workingSets).toBe(6);
    expect(summary.totalReps).toBe(8 + 7 + 10 + 8);
    expect(summary.volumeKg).toBe(80 * 8 + 80 * 7);
    expect(summary.cardioDistanceM).toBe(5000);
    expect(summary.cardioDurationSeconds).toBe(1500);
    expect(summary.muscleSets.chest).toBe(2);
    expect(summary.muscleSets.triceps).toBe(1); // 2 sets × 0.5
    expect(summary.muscleSets.lats).toBe(2);
    expect(summary.muscleSets.quads).toBeUndefined(); // cardio excluded
    expect(summary.muscleSets.side_delts).toBeUndefined(); // skipped excluded
    // Each set counts once per group: a pull-up trains the back (lats, upper back) once, not 1.5 times.
    expect(summary.groupSets).toEqual({ chest: 2, back: 2, shoulders: 1, arms: 2, core: 1, legs: 0.5 });
  });

  it('gives each muscle group 1 for a primary muscle, otherwise 0.5 for a secondary one', () => {
    expect(setGroupShares(['quads', 'glutes'], ['hamstrings', 'adductors', 'lower_back', 'abs'])).toEqual({ legs: 1, back: 0.5, core: 0.5 });
    expect(setGroupShares(['lats'], ['upper_back', 'biceps'])).toEqual({ back: 1, arms: 0.5 });
    expect(setGroupShares([], [])).toEqual({});
  });

  it('handles an empty or still-running session', () => {
    const active = session([], { status: 'active', endedAt: null, startedAt: '2026-12-16T09:00:00.000Z' });
    expect(summarizeSession(active, new Date('2026-12-16T09:30:00.000Z')).durationSeconds).toBe(1800);
    expect(summarizeSession(session([], { startedAt: 'garbage' })).durationSeconds).toBe(0);
  });
});

describe('records', () => {
  const history = [
    sessionExercise('barbell-bench-press', [doneSet(80, 8), doneSet(85, 5)]),
    sessionExercise('barbell-bench-press', [doneSet(82.5, 6)]),
  ];

  it('computes bests across history, ignoring warm-ups', () => {
    const bests = computeBests([...history, sessionExercise('barbell-bench-press', [doneSet(200, 1, { setType: 'warmup' })])]);
    expect(bests.maxWeightKg).toBe(85);
    expect(bests.maxReps).toBe(8);
    expect(bests.maxSetVolumeKg).toBe(640);
    expect(bests.bestE1rmKg).toBeCloseTo(101.33, 1); // max(85 × (1 + 5/30) = 99.17, 80 × (1 + 8/30) = 101.33)
  });

  it('detects new records and reports previous values', () => {
    const previous = new Map([['barbell-bench-press', computeBests(history)]]);
    const today = session([sessionExercise('barbell-bench-press', [doneSet(87.5, 5), doneSet(80, 9)])]);
    const records = detectPersonalRecords(today, previous);
    const kinds = records.map((r) => r.kind).sort();
    expect(kinds).toEqual(['bestE1rmKg', 'maxReps', 'maxSetVolumeKg', 'maxWeightKg']);
    expect(records.find((r) => r.kind === 'maxWeightKg')).toMatchObject({ value: 87.5, previous: 85 });
  });

  it('does not flag first-ever performances or ties', () => {
    const first = session([sessionExercise('deadlift', [doneSet(140, 5)])]);
    expect(detectPersonalRecords(first, new Map())).toEqual([]);
    const previous = new Map([['barbell-bench-press', computeBests(history)]]);
    const tie = session([sessionExercise('barbell-bench-press', [doneSet(85, 5)])]);
    expect(detectPersonalRecords(tie, previous)).toEqual([]);
  });

  it('never counts assistance as a weight record', () => {
    const bests = computeBests([sessionExercise('assisted-pull-up', [doneSet(40, 8)])]);
    expect(bests.maxWeightKg).toBeNull();
    expect(bests.maxReps).toBe(8);
  });
});

describe('suggestProgression', () => {
  it('adds weight once every working set hits the top of the range', () => {
    const s = suggestProgression({
      previousSets: [doneSet(70, 8), doneSet(70, 8), doneSet(70, 8)],
      trackingType: 'weight_reps',
      repsMin: 6,
      repsMax: 8,
      incrementKg: 2.5,
    });
    expect(s).toEqual({ weightKg: 72.5, reps: 6, reason: 'increase_weight' });
  });

  it('adds a rep otherwise', () => {
    const s = suggestProgression({
      previousSets: [doneSet(70, 8), doneSet(70, 7), doneSet(70, 6)],
      trackingType: 'weight_reps',
      repsMin: 6,
      repsMax: 8,
      incrementKg: 2.5,
    });
    expect(s).toEqual({ weightKg: 70, reps: 7, reason: 'increase_reps' });
  });

  it('progresses body-weight exercises by reps', () => {
    expect(
      suggestProgression({ previousSets: [doneSet(null, 10)], trackingType: 'bodyweight_reps', repsMin: 8, repsMax: 12, incrementKg: 2.5 }),
    ).toEqual({ weightKg: null, reps: 11, reason: 'increase_reps' });
  });

  it('returns null without history or for timed exercises', () => {
    expect(suggestProgression({ previousSets: [], trackingType: 'weight_reps', repsMin: 8, repsMax: 12, incrementKg: 2.5 })).toBeNull();
    expect(
      suggestProgression({ previousSets: [doneSet(null, null, { durationSeconds: 60 })], trackingType: 'duration', repsMin: null, repsMax: null, incrementKg: 0 }),
    ).toBeNull();
  });

  it('ignores warm-ups and drop sets when deciding', () => {
    const s = suggestProgression({
      previousSets: [doneSet(40, 12, { setType: 'warmup' }), doneSet(70, 8), doneSet(50, 15, { setType: 'drop' })],
      trackingType: 'weight_reps',
      repsMin: 6,
      repsMax: 8,
      incrementKg: 2.5,
    });
    expect(s?.weightKg).toBe(72.5);
  });
});
