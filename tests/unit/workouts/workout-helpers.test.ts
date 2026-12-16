import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';
import type { Exercise, TrackingType } from '@/features/exercises/types';
import {
  completedSetCount,
  elapsedSeconds,
  nextInSuperset,
  nextUpLabel,
  restSecondsFor,
  setLabels,
  supersetLetters,
  totalSetCount,
  upNextIndex,
} from '@/features/workouts/active/selectors';
import { applyProgression, completeWithSuggestion, suggestionFor } from '@/features/workouts/active/suggestions';
import { describeSet, formatRecordValue, loadText, RECORD_KINDS_FOR } from '@/features/workouts/format';
import { bestsByExercise, exerciseHistory, mergeBests, previousPerformance, recordHistory } from '@/features/workouts/logic/records';
import { EMPTY_BESTS } from '@/features/workouts/logic/performance';
import {
  addExercisesToDraft,
  addTarget,
  defaultTargetsFor,
  describeTarget,
  emptyRoutineDraft,
  routineDraftFromSession,
  sameDraft,
  targetSummary,
} from '@/features/workouts/logic/routine-draft';
import { RoutineDraftSchema, ROUTINE_LIMITS } from '@/features/workouts/schemas';
import { ROUTINE_TEMPLATES, templateEquipment, templateToDraft } from '@/features/workouts/templates';
import { emptySet, type SetTarget, type WorkoutSet } from '@/features/workouts/types';

import { doneSet, seqId, session, sessionExercise } from '../../helpers/factories';

const CATALOG = new Map(EXERCISE_CATALOG.map((e) => [e.id, e]));
const byTracking = (t: TrackingType): Exercise => EXERCISE_CATALOG.find((e) => e.trackingType === t)!;
const pending = (extra: Partial<WorkoutSet> = {}): WorkoutSet => ({ ...emptySet(seqId()), ...extra });
const target = (patch: Partial<SetTarget> = {}): SetTarget => ({ setType: 'working', repsMin: null, repsMax: null, weightKg: null, durationSeconds: null, distanceM: null, ...patch });

describe('personal records', () => {
  const at = (day: number, sets: WorkoutSet[], extra = {}) =>
    session([sessionExercise('barbell-bench-press', sets)], { startedAt: `2026-12-${String(day).padStart(2, '0')}T09:00:00.000Z`, endedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`, ...extra });

  it('judges each record only against what came before, newest first', () => {
    const history = [at(3, [doneSet(80, 5)]), at(1, [doneSet(60, 5)]), at(2, [doneSet(70, 5)])];
    const events = recordHistory(history).filter((e) => e.kind === 'maxWeightKg');
    expect(events.map((e) => [e.value, e.previous])).toEqual([
      [80, 70],
      [70, 60],
    ]);
  });

  it('ignores workouts that were not completed', () => {
    const history = [at(1, [doneSet(60, 5)]), at(2, [doneSet(200, 5)], { status: 'discarded' }), at(3, [doneSet(300, 5)], { status: 'active' })];
    expect(bestsByExercise(history).get('barbell-bench-press')?.maxWeightKg).toBe(60);
  });

  it('can leave out one workout (the one being reviewed)', () => {
    const first = at(1, [doneSet(60, 5)]);
    const second = at(2, [doneSet(90, 5)]);
    expect(bestsByExercise([first, second], second.id).get('barbell-bench-press')?.maxWeightKg).toBe(60);
  });

  it('merges bests, treating missing values as unknown rather than zero', () => {
    expect(mergeBests(EMPTY_BESTS, EMPTY_BESTS)).toEqual(EMPTY_BESTS);
    expect(mergeBests({ ...EMPTY_BESTS, maxReps: 5 }, { ...EMPTY_BESTS, maxReps: 3, maxWeightKg: 40 })).toMatchObject({ maxReps: 5, maxWeightKg: 40 });
  });

  it('finds the latest completed performance, skipping skipped exercises', () => {
    const older = at(1, [doneSet(60, 5)]);
    const skipped = session([sessionExercise('barbell-bench-press', [doneSet(70, 5)], { skipped: true })], { startedAt: '2026-12-02T09:00:00.000Z' });
    const unfinished = session([sessionExercise('barbell-bench-press', [pending({ weightKg: 99, reps: 1 })])], { startedAt: '2026-12-03T09:00:00.000Z' });
    expect(previousPerformance([older, skipped, unfinished], 'barbell-bench-press')?.sets[0]?.weightKg).toBe(60);
    expect(previousPerformance([older], 'barbell-bench-press', older.id)).toBeNull();
    expect(previousPerformance([], 'barbell-bench-press')).toBeNull();
    expect(exerciseHistory([older, skipped], 'barbell-bench-press').map((h) => h.session.id)).toEqual([older.id]);
  });
});

describe('set suggestions', () => {
  it('suggests last time’s matching set, warm-ups with warm-ups', () => {
    const previous = sessionExercise('barbell-bench-press', [doneSet(40, 10, { setType: 'warmup' }), doneSet(80, 8), doneSet(80, 7)]);
    const now = sessionExercise('barbell-bench-press', [pending({ setType: 'warmup' }), pending(), pending(), pending()]);
    expect(suggestionFor(now, 0, previous)).toMatchObject({ weightKg: 40, reps: 10, source: 'previous' });
    expect(suggestionFor(now, 1, previous)).toMatchObject({ weightKg: 80, reps: 8 });
    expect(suggestionFor(now, 2, previous)).toMatchObject({ weightKg: 80, reps: 7 });
    // More sets than last time: repeat the last one.
    expect(suggestionFor(now, 3, previous)).toMatchObject({ weightKg: 80, reps: 7 });
    expect(suggestionFor(now, 9, previous)).toMatchObject({ source: null });
  });

  it('falls back to the routine target, with a hint for a range', () => {
    const exercise = sessionExercise('barbell-bench-press', [pending(), pending()], { targets: [target({ repsMin: 8, repsMax: 12, weightKg: 60 }), target({ repsMin: 5, repsMax: 5 })] });
    expect(suggestionFor(exercise, 0, null)).toMatchObject({ weightKg: 60, reps: null, repsHint: '8–12', source: 'target' });
    expect(suggestionFor(exercise, 1, null)).toMatchObject({ reps: 5, repsHint: null, source: 'target' });
    expect(suggestionFor(sessionExercise('barbell-bench-press', [pending()]), 0, null).source).toBeNull();
  });

  it('fills an untouched set with the suggestion, but never overwrites typed values', () => {
    const exercise = sessionExercise('barbell-bench-press', [pending(), pending({ weightKg: 50, reps: 3 })]);
    const s = session([exercise], { status: 'active', endedAt: null });
    const suggestion = { weightKg: 80, reps: 8, durationSeconds: null, distanceM: null, repsHint: null, source: 'previous' as const };
    const a = completeWithSuggestion(s, exercise.id, exercise.sets[0]!.id, suggestion, '2026-12-16T09:10:00.000Z');
    expect(a.exercises[0]!.sets[0]).toMatchObject({ weightKg: 80, reps: 8, completedAt: '2026-12-16T09:10:00.000Z' });
    const b = completeWithSuggestion(a, exercise.id, exercise.sets[1]!.id, suggestion, '2026-12-16T09:12:00.000Z');
    expect(b.exercises[0]!.sets[1]).toMatchObject({ weightKg: 50, reps: 3 });
  });

  it('applies a progression only to empty, pending working sets', () => {
    const exercise = sessionExercise('barbell-bench-press', [pending({ setType: 'warmup' }), doneSet(80, 8), pending(), pending({ reps: 4 })]);
    const s = session([exercise], { status: 'active', endedAt: null });
    const next = applyProgression(s, exercise.id, { weightKg: 82.5, reps: 8, reason: 'increase_weight' }, '2026-12-16T09:10:00.000Z');
    expect(next.exercises[0]!.sets.map((x) => x.weightKg)).toEqual([null, 80, 82.5, null]);
    expect(applyProgression(s, 'missing', { weightKg: 1, reps: 1, reason: 'repeat' }, '2026-12-16T09:10:00.000Z')).toBe(s);
  });
});

describe('formatting', () => {
  it('describes sets for each way of tracking', () => {
    expect(describeSet(doneSet(80, 8), 'weight_reps', 'metric')).toBe('80 kg × 8');
    expect(describeSet(doneSet(80, 8), 'weight_reps', 'imperial')).toBe('176.4 lb × 8');
    expect(describeSet(doneSet(null, 1), 'bodyweight_reps', 'metric')).toBe('1 rep');
    expect(describeSet(doneSet(10, 6), 'weighted_bodyweight', 'metric')).toBe('+10 kg × 6');
    expect(describeSet(doneSet(20, 6), 'assisted_bodyweight', 'metric')).toBe('−20 kg × 6');
    expect(describeSet(doneSet(null, null, { durationSeconds: 90 }), 'duration', 'metric')).toBe('01:30');
  });

  it('formats records and loads', () => {
    expect(formatRecordValue('maxReps', 1, 'metric')).toBe('1 rep');
    expect(formatRecordValue('maxReps', 12, 'metric')).toBe('12 reps');
    expect(formatRecordValue('maxWeightKg', 100, 'imperial')).toBe('220.5 lb');
    expect(loadText(null, 'metric')).toBe('');
    for (const kinds of Object.values(RECORD_KINDS_FOR)) expect(kinds.length).toBeGreaterThan(0);
  });
});

describe('routine drafts', () => {
  it('gives every kind of exercise sensible starting targets', () => {
    for (const t of Object.keys(RECORD_KINDS_FOR) as TrackingType[]) {
      expect(defaultTargetsFor({ trackingType: t, category: 'strength' }).length).toBeGreaterThan(0);
    }
  });

  it('stops adding exercises at the routine limit and says how many were left out', () => {
    const many = Array.from({ length: ROUTINE_LIMITS.maxExercises + 7 }, () => byTracking('weight_reps'));
    const { draft, skipped } = addExercisesToDraft(emptyRoutineDraft(), many, seqId);
    expect(draft.exercises).toHaveLength(ROUTINE_LIMITS.maxExercises);
    expect(skipped).toBe(7);
    expect(addExercisesToDraft(draft, [byTracking('weight_reps')], seqId)).toMatchObject({ skipped: 1 });
  });

  it('adds set targets modelled on the last working set, up to the limit', () => {
    const snap = { trackingType: 'weight_reps' as const, category: 'strength' as const };
    expect(addTarget([target({ setType: 'warmup' })], snap)).toHaveLength(2);
    expect(addTarget([target({ setType: 'drop', repsMin: 10 })], snap)[1]).toMatchObject({ setType: 'working', repsMin: 10 });
    const full = Array.from({ length: ROUTINE_LIMITS.maxTargets }, () => target());
    expect(addTarget(full, snap)).toHaveLength(ROUTINE_LIMITS.maxTargets);
  });

  it('describes targets in the person’s units', () => {
    expect(describeTarget(target({ weightKg: 60, repsMin: 8, repsMax: 12 }), 'weight_reps', 'metric')).toBe('60 kg × 8–12 reps');
    expect(describeTarget(target(), 'weight_reps', 'metric')).toBe('Open');
    expect(describeTarget(target({ durationSeconds: 30 }), 'duration', 'metric')).toBe('00:30');
    expect(targetSummary([], 'weight_reps', 'metric')).toBe('No sets yet');
    expect(targetSummary([target({ setType: 'warmup' }), target({ repsMin: 8, repsMax: 12 }), target({ repsMin: 8, repsMax: 12 })], 'weight_reps', 'metric')).toBe(
      '1 warm-up + 2 × 8–12 reps',
    );
    expect(targetSummary([target({ repsMin: 5 }), target({ repsMin: 8 })], 'weight_reps', 'metric')).toBe('2 sets');
  });

  it('repeats a finished workout as a valid routine', () => {
    const finished = session([
      sessionExercise('barbell-bench-press', [doneSet(80, 8), pending({ weightKg: 1, reps: 1 })]),
      sessionExercise('back-squat', [doneSet(100, 5)], { skipped: true }),
      sessionExercise('pull-up', [pending()]),
    ]);
    const draft = routineDraftFromSession({ ...finished, name: 'x'.repeat(200) }, seqId);
    expect(draft.name).toHaveLength(ROUTINE_LIMITS.maxName);
    expect(draft.exercises.map((e) => e.exerciseId)).toEqual(['barbell-bench-press']);
    expect(draft.exercises[0]!.targets).toEqual([expect.objectContaining({ weightKg: 80, repsMin: 8, repsMax: 8 })]);
    expect(RoutineDraftSchema.safeParse(draft).success).toBe(true);
    expect(sameDraft(draft, JSON.parse(JSON.stringify(draft)))).toBe(true);
  });
});

describe('starter routines', () => {
  it.each(ROUTINE_TEMPLATES.map((t) => [t.name, t] as const))('%s uses only catalog exercises and saves as a valid routine', (_name, template) => {
    for (const t of template.exercises) expect(CATALOG.has(t.exerciseId)).toBe(true);
    const draft = templateToDraft(template, CATALOG, seqId);
    expect(draft.exercises).toHaveLength(template.exercises.length);
    const result = RoutineDraftSchema.safeParse(draft);
    expect(result.error?.issues).toBeUndefined();
    expect(templateEquipment(template, CATALOG)).not.toContain('bodyweight');
  });

  it('skips exercises missing from the catalog', () => {
    const template = ROUTINE_TEMPLATES[0]!;
    expect(templateToDraft(template, new Map(), seqId).exercises).toEqual([]);
  });
});

describe('workout in progress', () => {
  it('measures elapsed time without going negative', () => {
    expect(elapsedSeconds({ startedAt: '2026-12-16T09:00:00.000Z' }, Date.parse('2026-12-16T09:01:30.900Z'))).toBe(90);
    expect(elapsedSeconds({ startedAt: '2026-12-16T09:00:00.000Z' }, Date.parse('2026-12-16T08:00:00.000Z'))).toBe(0);
    expect(elapsedSeconds({ startedAt: 'garbage' }, Date.now())).toBe(0);
  });

  it('picks the rest time and keeps it in range', () => {
    expect(restSecondsFor({ restSeconds: null }, 120)).toBe(120);
    expect(restSecondsFor({ restSeconds: 45 }, 120)).toBe(45);
    expect(restSecondsFor({ restSeconds: 0 }, 120)).toBe(0);
    expect(restSecondsFor({ restSeconds: -5 }, 120)).toBe(0);
    expect(restSecondsFor({ restSeconds: 1e9 }, 120)).toBe(3600);
    expect(restSecondsFor({ restSeconds: Number.NaN }, 120)).toBe(0);
  });

  it('labels sets and supersets', () => {
    expect(setLabels([{ setType: 'warmup' }, { setType: 'working' }, { setType: 'drop' }, { setType: 'warmup' }])).toEqual(['W', '1', '2', 'W']);
    expect([...supersetLetters([{ supersetGroup: 7 }, { supersetGroup: 7 }, { supersetGroup: null }, { supersetGroup: 2 }]).entries()]).toEqual([
      [7, 'A'],
      [2, 'B'],
    ]);
  });

  it('moves through a superset round before resting, then on to the next exercise', () => {
    const a = sessionExercise('barbell-bench-press', [doneSet(80, 8), pending()], { supersetGroup: 1 });
    const b = sessionExercise('barbell-row', [pending(), pending()], { supersetGroup: 1 });
    const c = sessionExercise('back-squat', [pending()]);
    const s = session([a, b, c], { status: 'active', endedAt: null });
    expect(nextInSuperset(s, a.id)?.id).toBe(b.id);
    expect(nextInSuperset(s, b.id)).toBeNull();
    expect(nextInSuperset(s, c.id)).toBeNull();
    expect(upNextIndex(s, a.id)).toBe(1);
    expect(upNextIndex(s, b.id)).toBe(0);
    expect(upNextIndex(s, 'unknown')).toBe(0);
    expect(nextUpLabel(s, c.id)).toBe(c.snapshot.name);
    expect(completedSetCount(s)).toBe(1);
    expect(totalSetCount(s)).toBe(5);
  });

  it('reports when every set is done', () => {
    const done = session([sessionExercise('barbell-bench-press', [doneSet(80, 8)])], { status: 'active', endedAt: null });
    expect(upNextIndex(done, done.exercises[0]!.id)).toBe(-1);
    expect(nextUpLabel(done, done.exercises[0]!.id)).toBeNull();
  });
});
