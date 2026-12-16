import {
  addExercise,
  addSet,
  completeSet,
  completionProblem,
  copyPreviousPerformance,
  createEmptySession,
  createSessionFromRoutine,
  discardSession,
  finishSession,
  MAX_SETS_PER_EXERCISE,
  moveExercise,
  nextExerciseIndex,
  pendingSets,
  removeExercise,
  removeSet,
  SessionError,
  setExerciseSkipped,
  substituteExercise,
  toggleSupersetWithNext,
  uncompleteSet,
  updateSet,
} from '@/features/workouts/logic/session';
import type { Routine, WorkoutSession } from '@/features/workouts/types';

import { doneSet, seqId, snapshot } from '../../helpers/factories';

const NOW = '2026-12-16T10:00:00.000Z';
const ctx = { nowIso: NOW, createId: seqId };

function base(): WorkoutSession {
  let s = createEmptySession({ id: 'session-1', name: '  ', nowIso: '2026-12-16T09:00:00.000Z', bodyweightKg: 80 });
  s = addExercise(s, snapshot('barbell-bench-press'), ctx);
  s = addExercise(s, snapshot('pull-up'), { ...ctx, setCount: 2 });
  return s;
}

describe('creating sessions', () => {
  it('defaults the name and status', () => {
    const s = base();
    expect(s.name).toBe('Workout');
    expect(s.status).toBe('active');
    expect(s.exercises.map((e) => e.sets.length)).toEqual([3, 2]);
  });

  it('snapshots routines so later routine edits do not leak into history', () => {
    const routine: Routine = {
      id: 'r1',
      name: 'Push day',
      notes: null,
      scheduledWeekdays: [1],
      position: 0,
      archivedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      exercises: [
        {
          id: 're1',
          exerciseId: 'barbell-bench-press',
          snapshot: snapshot('barbell-bench-press'),
          supersetGroup: null,
          restSeconds: 150,
          notes: 'Pause on chest',
          targets: [
            { setType: 'warmup', repsMin: 10, repsMax: 10, weightKg: 40, durationSeconds: null, distanceM: null },
            { setType: 'working', repsMin: 6, repsMax: 8, weightKg: 80, durationSeconds: null, distanceM: null },
          ],
        },
      ],
    };
    const s = createSessionFromRoutine(routine, { id: 's', nowIso: NOW, createId: seqId, bodyweightKg: null });
    expect(s.routineId).toBe('r1');
    expect(s.exercises[0]!.sets.map((x) => x.setType)).toEqual(['warmup', 'working']);
    expect(s.exercises[0]!.restSeconds).toBe(150);
    routine.exercises[0]!.snapshot.primaryMuscles.push('biceps');
    routine.exercises[0]!.targets[0]!.repsMin = 99;
    expect(s.exercises[0]!.snapshot.primaryMuscles).toEqual(['chest']);
    expect(s.exercises[0]!.targets[0]!.repsMin).toBe(10);
  });

  it('gives routine exercises without targets one empty set', () => {
    const routine = {
      id: 'r', name: 'R', notes: null, scheduledWeekdays: [], position: 0, archivedAt: null, createdAt: NOW, updatedAt: NOW,
      exercises: [{ id: 'x', exerciseId: 'plank', snapshot: snapshot('plank'), supersetGroup: null, restSeconds: null, notes: null, targets: [] }],
    } satisfies Routine;
    expect(createSessionFromRoutine(routine, { id: 's', nowIso: NOW, createId: seqId, bodyweightKg: null }).exercises[0]!.sets).toHaveLength(1);
  });
});

describe('editing sets', () => {
  it('validates values before storing them', () => {
    const s = base();
    const ex = s.exercises[0]!;
    const set = ex.sets[0]!;
    const updated = updateSet(s, ex.id, set.id, { weightKg: 80, reps: 8 }, NOW);
    expect(updated.exercises[0]!.sets[0]).toMatchObject({ weightKg: 80, reps: 8 });
    expect(s.exercises[0]!.sets[0]!.weightKg).toBeNull(); // immutability

    for (const bad of [{ weightKg: -1 }, { weightKg: 5000 }, { reps: 2.5 }, { reps: -3 }, { rpe: 11 }, { rpe: 7.3 }, { rir: 12 }, { tempo: 'fast' }, { notes: 'x'.repeat(501) }]) {
      expect(() => updateSet(s, ex.id, set.id, bad, NOW)).toThrow(SessionError);
    }
  });

  it('rejects assisted reps above total reps and conflicting RPE/RIR', () => {
    const s = base();
    const ex = s.exercises[0]!;
    expect(() => updateSet(s, ex.id, ex.sets[0]!.id, { reps: 5, assistedReps: 6 }, NOW)).toThrow(/Assisted reps/);
    expect(() => updateSet(s, ex.id, ex.sets[0]!.id, { rpe: 10, rir: 5 }, NOW)).toThrow(/disagree/);
    expect(() => updateSet(s, ex.id, ex.sets[0]!.id, { rpe: 8, rir: 2, toFailure: false }, NOW)).not.toThrow();
  });

  it('stores drop-set segments and failure independently of set type', () => {
    const s = base();
    const ex = s.exercises[0]!;
    const updated = updateSet(s, ex.id, ex.sets[2]!.id, { setType: 'drop', toFailure: true, weightKg: 70, reps: 8, dropSegments: [{ weightKg: 50, reps: 10 }] }, NOW);
    expect(updated.exercises[0]!.sets[2]).toMatchObject({ setType: 'drop', toFailure: true });
    expect(() =>
      updateSet(s, ex.id, ex.sets[2]!.id, { dropSegments: Array.from({ length: 11 }, () => ({ weightKg: 10, reps: 1 })) }, NOW),
    ).toThrow(/10 drop/);
  });

  it('requires the right values to complete a set for each tracking type', () => {
    const s = base();
    const bench = s.exercises[0]!;
    expect(() => completeSet(s, bench.id, bench.sets[0]!.id, NOW)).toThrow(/weight/);
    let next = updateSet(s, bench.id, bench.sets[0]!.id, { weightKg: 60 }, NOW);
    expect(() => completeSet(next, bench.id, bench.sets[0]!.id, NOW)).toThrow(/reps/);
    next = updateSet(next, bench.id, bench.sets[0]!.id, { reps: 10 }, NOW);
    next = completeSet(next, bench.id, bench.sets[0]!.id, NOW);
    expect(next.exercises[0]!.sets[0]!.completedAt).toBe(NOW);
    next = uncompleteSet(next, bench.id, bench.sets[0]!.id, NOW);
    expect(next.exercises[0]!.sets[0]!.completedAt).toBeNull();

    const blank = { ...doneSet(null, null), completedAt: null };
    expect(completionProblem({ ...blank, reps: 5 }, 'bodyweight_reps')).toBeNull();
    expect(completionProblem(blank, 'duration')).toMatch(/how long/);
    expect(completionProblem({ ...blank, distanceM: 400 }, 'distance_duration')).toBeNull();
    expect(completionProblem({ ...blank, weightKg: 0, reps: 5 }, 'weight_reps')).toBeNull(); // e.g. band or empty machine
  });

  it('adds and removes sets within limits', () => {
    let s = base();
    const ex = s.exercises[1]!;
    for (let i = s.exercises[1]!.sets.length; i < MAX_SETS_PER_EXERCISE; i += 1) s = addSet(s, ex.id, ctx);
    expect(s.exercises[1]!.sets).toHaveLength(MAX_SETS_PER_EXERCISE);
    expect(() => addSet(s, ex.id, ctx)).toThrow(/up to/);
    s = removeSet(s, ex.id, s.exercises[1]!.sets[0]!.id, NOW);
    expect(s.exercises[1]!.sets).toHaveLength(MAX_SETS_PER_EXERCISE - 1);
    expect(() => removeSet(s, ex.id, 'missing', NOW)).toThrow(SessionError);
  });

  it('copies previous performance only into empty pending sets', () => {
    let s = base();
    const ex = s.exercises[0]!;
    s = updateSet(s, ex.id, ex.sets[1]!.id, { weightKg: 90, reps: 3 }, NOW);
    s = copyPreviousPerformance(s, ex.id, [doneSet(70, 8), doneSet(72.5, 8)], NOW);
    expect(s.exercises[0]!.sets.map((x) => [x.weightKg, x.reps])).toEqual([
      [70, 8],
      [90, 3],
      [72.5, 8],
    ]);
    expect(copyPreviousPerformance(s, ex.id, [], NOW)).toBe(s);
  });
});

describe('editing exercises', () => {
  it('reorders, skips and removes exercises', () => {
    let s = base();
    s = moveExercise(s, 0, 1, NOW);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['pull-up', 'barbell-bench-press']);
    expect(() => moveExercise(s, 0, 5, NOW)).toThrow(SessionError);
    expect(moveExercise(s, 1, 1, NOW)).toBe(s);
    s = setExerciseSkipped(s, s.exercises[0]!.id, true, NOW);
    expect(s.exercises[0]!.skipped).toBe(true);
    s = removeExercise(s, s.exercises[0]!.id, NOW);
    expect(s.exercises).toHaveLength(1);
    expect(() => removeExercise(s, 'nope', NOW)).toThrow(/not found/);
  });

  it('substitutes exercises only before any set is completed', () => {
    let s = base();
    const ex = s.exercises[0]!;
    s = substituteExercise(s, ex.id, snapshot('dumbbell-bench-press'), ctx);
    expect(s.exercises[0]).toMatchObject({ exerciseId: 'dumbbell-bench-press', substitutedFromExerciseId: 'barbell-bench-press' });
    expect(s.exercises[0]!.sets).toHaveLength(3);
    s = updateSet(s, ex.id, s.exercises[0]!.sets[0]!.id, { weightKg: 30, reps: 10 }, NOW);
    s = completeSet(s, ex.id, s.exercises[0]!.sets[0]!.id, NOW);
    expect(() => substituteExercise(s, ex.id, snapshot('push-up'), ctx)).toThrow(/completed sets/);
  });

  it('links and unlinks supersets', () => {
    let s = base();
    s = toggleSupersetWithNext(s, s.exercises[0]!.id, NOW);
    expect(s.exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);
    s = toggleSupersetWithNext(s, s.exercises[0]!.id, NOW);
    expect(s.exercises.map((e) => e.supersetGroup)).toEqual([null, null]);
    expect(() => toggleSupersetWithNext(s, s.exercises[1]!.id, NOW)).toThrow(/another exercise/);
  });
});

describe('finishing', () => {
  function withWork(): WorkoutSession {
    let s = base();
    const bench = s.exercises[0]!;
    s = updateSet(s, bench.id, bench.sets[0]!.id, { weightKg: 80, reps: 8 }, NOW);
    s = completeSet(s, bench.id, bench.sets[0]!.id, NOW);
    s = updateSet(s, bench.id, bench.sets[1]!.id, { weightKg: 80, reps: 7 }, NOW); // filled but pending
    return s;
  }

  it('summarises pending sets', () => {
    expect(pendingSets(withWork())).toEqual({ pendingWithValues: 1, pendingEmpty: 3, completed: 1 });
  });

  it('discards pending sets and marks empty exercises as skipped', () => {
    const done = finishSession(withWork(), { nowIso: '2026-12-16T10:30:00.000Z', pendingMode: 'discard', rating: 4, notes: '  Felt strong  ' });
    expect(done.status).toBe('completed');
    expect(done.endedAt).toBe('2026-12-16T10:30:00.000Z');
    expect(done.exercises[0]!.sets).toHaveLength(1);
    expect(done.exercises[1]).toMatchObject({ skipped: true, sets: [] });
    expect(done.rating).toBe(4);
    expect(done.notes).toBe('Felt strong');
  });

  it('can complete pending sets that already have valid values', () => {
    const done = finishSession(withWork(), { nowIso: NOW, pendingMode: 'complete_valid' });
    expect(done.exercises[0]!.sets.map((x) => x.reps)).toEqual([8, 7]);
  });

  it('refuses to save an empty workout', () => {
    expect(() => finishSession(base(), { nowIso: NOW, pendingMode: 'complete_valid' })).toThrow(/at least one set/);
  });

  it('validates the rating and never ends before it started', () => {
    expect(() => finishSession(withWork(), { nowIso: NOW, pendingMode: 'discard', rating: 6 })).toThrow(/Rating/);
    const s = finishSession(withWork(), { nowIso: '2020-01-01T00:00:00.000Z', pendingMode: 'discard' });
    expect(s.endedAt).toBe(s.startedAt);
  });

  it('blocks edits after the workout ends', () => {
    const done = finishSession(withWork(), { nowIso: NOW, pendingMode: 'discard' });
    expect(() => addExercise(done, snapshot('plank'), ctx)).toThrow(/already ended/);
    expect(discardSession(base(), NOW).status).toBe('discarded');
  });

  it('finds the next exercise with pending sets', () => {
    let s = base();
    expect(nextExerciseIndex(s)).toBe(0);
    s = setExerciseSkipped(s, s.exercises[0]!.id, true, NOW);
    expect(nextExerciseIndex(s)).toBe(1);
    expect(nextExerciseIndex(createEmptySession({ id: 'e', name: 'x', nowIso: NOW, bodyweightKg: null }))).toBe(0);
  });
});
