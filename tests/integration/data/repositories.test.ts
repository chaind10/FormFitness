/**
 * @jest-environment node
 */
import { createExercisesRepository } from '@/features/exercises/repository';
import { createTargetsRepository } from '@/features/goals/repository';
import { createNutritionRepository } from '@/features/nutrition/repository';
import type { CustomFoodInput } from '@/features/nutrition/schemas';
import { createProfileRepository } from '@/features/profile/repository';
import { createMeasurementsRepository } from '@/features/progress/repository';
import { createWorkoutsRepository, type RoutineDraft } from '@/features/workouts/repository';
import { NotFoundError, ValidationError } from '@/services/data/context';
import type { DayKey } from '@/utils/dates';

import { createTestContext } from '../../helpers/db';
import { doneSet, foodSnapshot, session, sessionExercise, snapshot } from '../../helpers/factories';

const day = (d: string) => d as DayKey;

async function outbox(ctx: Awaited<ReturnType<typeof createTestContext>>['ctx']) {
  return ctx.db.all<{ table_name: string; row_id: string }>('SELECT table_name, row_id FROM outbox ORDER BY table_name, row_id');
}

describe('profile repository', () => {
  it('creates a local profile once and validates updates', async () => {
    const { ctx } = await createTestContext();
    const repo = createProfileRepository(ctx);
    const created = await repo.ensureLocal();
    expect(await repo.ensureLocal()).toEqual(created);

    const updated = await repo.update({ displayName: '  Sam  ', heightCm: 180, unitSystem: 'imperial' });
    expect(updated.displayName).toBe('Sam');
    expect(updated.updatedAt > created.updatedAt).toBe(true);

    const twelve = new Date();
    twelve.setFullYear(twelve.getFullYear() - 12);
    await expect(repo.update({ dateOfBirth: twelve.toISOString().slice(0, 10) })).rejects.toThrow('13 and over');
    await expect(repo.update({ heightCm: 20 })).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repo.update({ mealSlots: [{ key: 'a', name: 'A' }, { key: 'a', name: 'B' }] }),
    ).rejects.toThrow('unique');
    await expect(repo.update({ avatarPath: 'someone-else/a.jpg' })).rejects.toThrow('own folder');
  });

  it('fails clearly when no profile exists yet', async () => {
    const { ctx } = await createTestContext();
    await expect(createProfileRepository(ctx).update({ displayName: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('targets repository', () => {
  const base = {
    primaryGoal: 'build_muscle' as const,
    goalPace: 'gentle' as const,
    caloriesKcal: 2600,
    proteinG: 150,
    carbsG: 300,
    fatG: 80,
    waterMl: 2800,
    workoutsPerWeek: 4,
    trackCalories: true,
    trackMacros: true,
    trackWater: true,
  };

  it('returns the targets in effect on a given day', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createTargetsRepository(ctx);
    await repo.save({ ...base, effectiveFrom: '2026-12-01' });
    clock.advance(1000);
    await repo.save({ ...base, effectiveFrom: '2026-12-10', caloriesKcal: 2400 });
    expect((await repo.activeOn(day('2026-11-30')))).toBeNull();
    expect((await repo.activeOn(day('2026-12-05')))?.caloriesKcal).toBe(2600);
    expect((await repo.activeOn(day('2026-12-16')))?.caloriesKcal).toBe(2400);
  });

  it('replaces the record when saving twice for the same day', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createTargetsRepository(ctx);
    const first = await repo.save({ ...base, effectiveFrom: '2026-12-16' });
    clock.advance(1000);
    const second = await repo.save({ ...base, effectiveFrom: '2026-12-16', proteinG: 160 });
    expect(second.id).toBe(first.id);
    expect(await repo.history()).toHaveLength(1);
  });

  it('rejects unsafe or malformed targets', async () => {
    const { ctx } = await createTestContext();
    const repo = createTargetsRepository(ctx);
    await expect(repo.save({ ...base, effectiveFrom: '2026-12-16', caloriesKcal: 800 })).rejects.toThrow('1,000');
    await expect(repo.save({ ...base, effectiveFrom: '2026-02-30' })).rejects.toThrow('Invalid date');
    await expect(repo.save({ ...base, effectiveFrom: '2026-12-16', proteinG: 12.5 })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('measurements repository', () => {
  it('keeps one record per day and finds the latest weight', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createMeasurementsRepository(ctx);
    await repo.save({ dayKey: '2026-12-14', weightKg: 80, bodyFatPct: null, waistCm: null, notes: null });
    await repo.save({ dayKey: '2026-12-15', weightKg: null, bodyFatPct: null, waistCm: 85, notes: ' ' });
    clock.advance(1000);
    const updated = await repo.save({ dayKey: '2026-12-14', weightKg: 79.6, bodyFatPct: null, waistCm: null, notes: null });
    expect((await repo.list()).map((m) => m.dayKey)).toEqual(['2026-12-14', '2026-12-15']);
    expect((await repo.latestWeight())?.weightKg).toBe(79.6);
    expect(await repo.remove(updated.id)).toBe(true);
    expect(await repo.latestWeight()).toBeNull();
    await expect(repo.save({ dayKey: '2026-12-16', weightKg: null, bodyFatPct: null, waistCm: null, notes: null })).rejects.toThrow(
      'at least one',
    );
    await expect(repo.save({ dayKey: '2026-12-16', weightKg: 1000, bodyFatPct: null, waistCm: null, notes: null })).rejects.toThrow(
      '400 kg',
    );
  });
});

describe('exercises repository', () => {
  const input = {
    name: 'Landmine Press',
    description: '',
    instructions: ['Press the bar up and forward.'],
    primaryMuscles: ['front_delts' as const],
    secondaryMuscles: ['triceps' as const],
    equipment: ['barbell' as const],
    difficulty: 'intermediate' as const,
    movementPattern: 'vertical_push' as const,
    category: 'strength' as const,
    trackingType: 'weight_reps' as const,
  };

  it('stores custom exercises alongside the catalog', async () => {
    const { ctx } = await createTestContext();
    const repo = createExercisesRepository(ctx);
    const custom = await repo.saveCustom(input);
    const all = await repo.all();
    expect(all.some((e) => e.id === 'barbell-bench-press')).toBe(true);
    expect(all.some((e) => e.id === custom.id && e.isCustom)).toBe(true);
    await repo.removeCustom(custom.id);
    expect((await repo.all()).some((e) => e.id === custom.id)).toBe(false);
    // Deleted custom exercises can still be looked up for history.
    expect((await repo.get(custom.id))?.name).toBe('Landmine Press');
  });

  it('validates custom exercises', async () => {
    const { ctx } = await createTestContext();
    const repo = createExercisesRepository(ctx);
    await expect(repo.saveCustom({ ...input, primaryMuscles: [] })).rejects.toThrow('main muscle');
    await expect(repo.saveCustom({ ...input, secondaryMuscles: ['front_delts'] })).rejects.toThrow('both');
    await expect(repo.saveCustom({ ...input, category: 'cardio' })).rejects.toThrow('cardio');
    await expect(repo.saveCustom(input, 'missing-id')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('toggles favourites idempotently', async () => {
    const { ctx } = await createTestContext();
    const repo = createExercisesRepository(ctx);
    await repo.setFavorite('push-up', true);
    await repo.setFavorite('push-up', true);
    expect([...(await repo.favoriteIds())]).toEqual(['push-up']);
    await repo.setFavorite('push-up', false);
    expect((await repo.favoriteIds()).size).toBe(0);
    await expect(repo.setFavorite('not-real', true)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('workouts repository', () => {
  const draft = (): RoutineDraft => ({
    name: 'Upper A',
    notes: null,
    scheduledWeekdays: [4, 1, 1],
    exercises: [
      {
        id: 're-1',
        exerciseId: 'barbell-bench-press',
        snapshot: snapshot('barbell-bench-press'),
        supersetGroup: null,
        restSeconds: 120,
        notes: null,
        targets: [{ setType: 'working', repsMin: 6, repsMax: 10, weightKg: 60, durationSeconds: null, distanceM: null }],
      },
    ],
  });

  it('saves, orders, duplicates and archives routines', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createWorkoutsRepository(ctx);
    const a = await repo.saveRoutine(draft());
    expect(a.scheduledWeekdays).toEqual([1, 4]);
    clock.advance(1000);
    const b = await repo.duplicateRoutine(a.id);
    expect(b.name).toBe('Upper A (copy)');
    expect(b.exercises[0]!.id).not.toBe(a.exercises[0]!.id);
    expect(b.position).toBe(1);
    await repo.reorderRoutines([b.id, a.id]);
    expect((await repo.listRoutines()).map((r) => r.id)).toEqual([b.id, a.id]);
    await repo.setRoutineArchived(a.id, true);
    expect((await repo.listRoutines()).map((r) => r.id)).toEqual([b.id]);
    expect((await repo.listRoutines({ includeArchived: true })).length).toBe(2);
  });

  it('validates routines', async () => {
    const { ctx } = await createTestContext();
    const repo = createWorkoutsRepository(ctx);
    await expect(repo.saveRoutine({ ...draft(), name: '  ' })).rejects.toThrow('Name your routine');
    const bad = draft();
    bad.exercises[0]!.targets[0] = { ...bad.exercises[0]!.targets[0]!, repsMin: 12, repsMax: 8 };
    await expect(repo.saveRoutine(bad)).rejects.toThrow('lowest rep target');
    await expect(repo.saveRoutine({ ...draft(), scheduledWeekdays: [7 as never] })).rejects.toBeInstanceOf(ValidationError);
  });

  it('keeps history independent from later routine edits', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createWorkoutsRepository(ctx);
    const routine = await repo.saveRoutine(draft());
    const done = session([sessionExercise('barbell-bench-press', [doneSet(60, 8)])], { id: 'aaaaaaaa-0000-4000-8000-000000000001', routineId: routine.id });
    await repo.saveCompletedSession(done);
    clock.advance(1000);
    await repo.saveRoutine({ ...draft(), name: 'Upper A (edited)', exercises: [] }, routine.id);
    const stored = await repo.getSession(done.id);
    expect(stored?.exercises[0]?.sets[0]?.weightKg).toBe(60);
    expect(stored?.name).toBe('Test workout');
  });

  it('persists the active workout until it is saved', async () => {
    const { ctx } = await createTestContext();
    const repo = createWorkoutsRepository(ctx);
    const active = session([sessionExercise('push-up', [doneSet(null, 12)])], { status: 'active', endedAt: null });
    await repo.saveActiveSession(active);
    expect((await repo.loadActiveSession())?.id).toBe(active.id);
    await expect(repo.saveCompletedSession(active)).rejects.toThrow('Only finished');
    await repo.saveCompletedSession({ ...active, status: 'completed', endedAt: '2026-12-16T10:00:00.000Z' });
    expect(await repo.loadActiveSession()).toBeNull();
    expect(await repo.listSessions()).toHaveLength(1);
  });

  it('ignores a corrupted active workout instead of crashing', async () => {
    const { ctx } = await createTestContext();
    await ctx.db.run("INSERT INTO kv (key, value) VALUES ('active_session', '{not json')");
    expect(await createWorkoutsRepository(ctx).loadActiveSession()).toBeNull();
  });

  it('validates session detail edits', async () => {
    const { ctx } = await createTestContext();
    const repo = createWorkoutsRepository(ctx);
    const done = await repo.saveCompletedSession(session([sessionExercise('push-up', [doneSet(null, 10)])]));
    await expect(repo.updateSessionDetails(done.id, { rating: 6 })).rejects.toThrow('1 to 5');
    await expect(repo.updateSessionDetails(done.id, { name: '' })).rejects.toThrow('between 1 and 80');
    expect((await repo.updateSessionDetails(done.id, { rating: 4, notes: '  felt good ' })).notes).toBe('felt good');
    await repo.removeSession(done.id);
    expect(await repo.listSessions()).toHaveLength(0);
  });

  describe('applying a weekly schedule', () => {
    const day = (name: string, scheduledWeekdays: RoutineDraft['scheduledWeekdays']): RoutineDraft => ({ ...draft(), name, scheduledWeekdays });

    it('adds each day as a scheduled routine after the existing ones', async () => {
      const { ctx } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      const mine = await repo.saveRoutine({ ...draft(), name: 'My own', scheduledWeekdays: [] });
      const saved = await repo.applySchedule([day('Upper body A', [5, 1, 1]), day('Lower body A', [2])]);
      expect(saved.map((r) => [r.name, r.scheduledWeekdays, r.position])).toEqual([
        ['Upper body A', [1, 5], mine.position + 1],
        ['Lower body A', [2], mine.position + 2],
      ]);
      const all = await repo.listRoutines();
      expect(all.map((r) => r.name)).toEqual(['My own', 'Upper body A', 'Lower body A']);
      expect(all.find((r) => r.name === 'My own')?.scheduledWeekdays).toEqual([]);
    });

    it('reuses a routine with the same name, keeping its exercises and edits', async () => {
      const { ctx, clock } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      const edited = await repo.saveRoutine({ ...draft(), name: 'Upper Body A', notes: 'my tweaks', scheduledWeekdays: [] });
      clock.advance(1000);
      const [reused] = await repo.applySchedule([{ ...day(' upper body a ', [4]), exercises: [] }]);
      expect(reused?.id).toBe(edited.id);
      expect(reused?.name).toBe('Upper Body A');
      expect(reused?.notes).toBe('my tweaks');
      expect(reused?.exercises).toHaveLength(1);
      expect(reused?.scheduledWeekdays).toEqual([4]);
      expect(reused!.updatedAt > edited.updatedAt).toBe(true);
      expect(await repo.listRoutines()).toHaveLength(1);
    });

    it('uses each existing routine once, and never reuses an archived one', async () => {
      const { ctx } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      const archived = await repo.saveRoutine({ ...draft(), name: 'Push', scheduledWeekdays: [] });
      await repo.setRoutineArchived(archived.id, true);
      const saved = await repo.applySchedule([day('Push', [1]), day('Push', [4])]);
      expect(saved[0]?.id).not.toBe(archived.id);
      expect(saved[1]?.id).not.toBe(saved[0]?.id);
      expect((await repo.listRoutines()).map((r) => r.scheduledWeekdays)).toEqual([[1], [4]]);
    });

    it('takes every other routine off the schedule without deleting it', async () => {
      const { ctx } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      const old = await repo.saveRoutine({ ...draft(), name: 'Old plan', scheduledWeekdays: [1, 3] });
      const loose = await repo.saveRoutine({ ...draft(), name: 'Loose', scheduledWeekdays: [] });
      await repo.applySchedule([day('Full body A', [1, 5])]);
      const all = await repo.listRoutines();
      expect(all.map((r) => r.id)).toEqual([old.id, loose.id, expect.any(String)]);
      expect(all.find((r) => r.id === old.id)?.scheduledWeekdays).toEqual([]);
      expect(all.find((r) => r.id === loose.id)?.updatedAt).toBe(loose.updatedAt);
      const changed = await outbox(ctx);
      expect(changed.filter((c) => c.table_name === 'routines').map((c) => c.row_id)).toContain(old.id);
    });

    it('validates every day before writing anything', async () => {
      const { ctx } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      const old = await repo.saveRoutine({ ...draft(), name: 'Old plan', scheduledWeekdays: [1] });
      await expect(repo.applySchedule([day('Fine', [2]), day('  ', [3])])).rejects.toBeInstanceOf(ValidationError);
      await expect(repo.applySchedule([day('Fine', [9 as never])])).rejects.toBeInstanceOf(ValidationError);
      const all = await repo.listRoutines();
      expect(all).toHaveLength(1);
      expect(all[0]?.id).toBe(old.id);
      expect(all[0]?.scheduledWeekdays).toEqual([1]);
    });

    it('clears the schedule when given no days', async () => {
      const { ctx } = await createTestContext();
      const repo = createWorkoutsRepository(ctx);
      await repo.saveRoutine({ ...draft(), name: 'Old plan', scheduledWeekdays: [1] });
      expect(await repo.applySchedule([])).toEqual([]);
      expect((await repo.listRoutines())[0]?.scheduledWeekdays).toEqual([]);
    });
  });
});

describe('nutrition repository', () => {
  const chicken = foodSnapshot();

  it('logs food with nutrients computed from the snapshot', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const entry = await repo.diary.add({ dayKey: day('2026-12-16'), mealKey: 'lunch', food: chicken, quantity: 1.5 });
    expect(entry.amount).toBe(150);
    expect(entry.nutrients.protein_g).toBeCloseTo(46.5);
    expect(entry.nutrients.energy_kcal).toBeCloseTo(247.5);
    const updated = await repo.diary.update(entry.id, { quantity: 0.3333333 });
    expect(updated.quantity).toBe(0.333);
    expect(updated.amount).toBeCloseTo(33.3);
  });

  it('rejects invalid diary input', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const ok = { dayKey: day('2026-12-16'), mealKey: 'lunch', food: chicken, quantity: 1 };
    await expect(repo.diary.add({ ...ok, quantity: 0 })).rejects.toThrow('greater than zero');
    await expect(repo.diary.add({ ...ok, quantity: Number.NaN })).rejects.toBeInstanceOf(ValidationError);
    await expect(repo.diary.add({ ...ok, quantity: 101 })).rejects.toThrow('100 servings');
    await expect(repo.diary.add({ ...ok, food: foodSnapshot({ servingAmount: 500 }), quantity: 30 })).rejects.toThrow('too large');
    await expect(repo.diary.add({ ...ok, mealKey: 'Lunch; DROP' })).rejects.toThrow('Choose a meal');
    await expect(repo.diary.add({ ...ok, dayKey: day('2026-13-01') })).rejects.toThrow('Invalid date');
  });

  it('moves, duplicates and copies meals and days', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const d1 = day('2026-12-15');
    const d2 = day('2026-12-16');
    const a = await repo.diary.add({ dayKey: d1, mealKey: 'breakfast', food: chicken, quantity: 1 });
    await repo.diary.add({ dayKey: d1, mealKey: 'breakfast', food: foodSnapshot({ foodId: 'bundled:oats', name: 'Oats' }), quantity: 2 });
    await repo.diary.add({ dayKey: d1, mealKey: 'dinner', food: chicken, quantity: 2 });

    const dup = await repo.diary.duplicate(a.id);
    expect(dup.position).toBe(2);
    const moved = await repo.diary.update(dup.id, { mealKey: 'snacks' });
    expect(moved.mealKey).toBe('snacks');
    expect(moved.position).toBe(0);

    const copied = await repo.diary.copyMeal({ fromDay: d1, fromMeal: 'breakfast', toDay: d2, toMeal: 'lunch' });
    expect(copied.map((e) => e.food.name)).toEqual(['Chicken breast, cooked', 'Oats']);
    const wholeDay = await repo.diary.copyDay(d1, d2);
    expect(wholeDay).toHaveLength(4);
    expect(await repo.diary.listDay(d2)).toHaveLength(6);
    await expect(repo.diary.copyDay(d2, d2)).rejects.toThrow('different day');

    const totals = await repo.diary.dailyTotals(d1, d2);
    expect(totals.get(d1)?.energy_kcal).toBeCloseTo(165 * 4 + 165 * 2);
  });

  it('caps entries per day', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const d = day('2026-12-16');
    for (let i = 0; i < 200; i++) await repo.diary.add({ dayKey: d, mealKey: 'snacks', food: chicken, quantity: 1 });
    await expect(repo.diary.add({ dayKey: d, mealKey: 'snacks', food: chicken, quantity: 1 })).rejects.toThrow('200 foods');
  });

  it('lists recent foods once each, most recent first', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    for (const [name, q] of [['A', 1], ['B', 2], ['A', 3]] as const) {
      clock.advance(1000);
      await repo.diary.add({ dayKey: day('2026-12-16'), mealKey: 'lunch', food: foodSnapshot({ foodId: `bundled:${name}`, name }), quantity: q });
    }
    expect((await repo.diary.recentFoods()).map((r) => [r.food.name, r.quantity])).toEqual([['A', 3], ['B', 2]]);
  });

  it('tracks water with sensible limits', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const d = day('2026-12-16');
    const log = await repo.water.add(d, 500);
    await repo.water.add(d, 250);
    expect(await repo.water.totalForDay(d)).toBe(750);
    await repo.water.remove(log.id);
    expect(await repo.water.totalForDay(d)).toBe(250);
    await expect(repo.water.add(d, 0)).rejects.toBeInstanceOf(ValidationError);
    await expect(repo.water.add(d, 250.5)).rejects.toThrow('whole');
    for (let i = 0; i < 3; i++) await repo.water.add(d, 5000);
    await expect(repo.water.add(d, 5000)).rejects.toThrow('20 L');
  });

  it('saves custom foods and finds them by any barcode form', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const input: CustomFoodInput = {
      name: 'Protein bar 100% whey',
      brand: null,
      barcode: '0 36000 29145 2',
      baseUnit: 'g',
      servingLabel: '1 bar',
      servingAmount: 60,
      energyKcal: 220,
      proteinG: 20,
      carbsG: 22,
      fatG: 7,
      fiberG: null,
      sugarsG: 3,
      saturatedFatG: null,
      sodiumMg: null,
    };
    const saved = await repo.customFoods.save(input);
    expect(saved.nutrientsPer100.protein_g).toBeCloseTo(33.333, 2);
    expect(saved.servings[0]!.label).toBe('1 bar (60 g)');
    expect((await repo.customFoods.findByBarcode('036000291452'))?.id).toBe(saved.id);
    expect((await repo.customFoods.findByBarcode('0036000291452'))?.id).toBe(saved.id);
    expect(await repo.customFoods.findByBarcode('not a code')).toBeNull();
    // LIKE wildcards in a search are treated literally.
    await repo.customFoods.save({ ...input, name: 'Plain oats', barcode: null });
    expect((await repo.customFoods.list('100%')).length).toBe(1);
    expect((await repo.customFoods.list('%')).map((f) => f.name)).toEqual(['Protein bar 100% whey']);
    expect((await repo.customFoods.list('_')).length).toBe(0);
    expect((await repo.customFoods.list('')).length).toBe(2);
    await expect(repo.customFoods.save({ ...input, servingAmount: 1 })).rejects.toThrow('more than the serving weight');
    await expect(
      repo.customFoods.save({ ...input, servingAmount: 1, energyKcal: 500, proteinG: null, carbsG: null, fatG: null, sugarsG: null }),
    ).rejects.toThrow('too high');
  });

  it('builds recipes from ingredient snapshots', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const recipe = await repo.recipes.save({
      name: 'Chicken rice',
      servings: 2,
      cookedWeightG: null,
      instructions: null,
      ingredients: [{ food: chicken, quantity: 2, amount: 200 }],
    });
    expect(recipe.ingredients[0]!.amount).toBe(200);
    await expect(repo.recipes.save({ ...recipe, ingredients: [] })).rejects.toThrow('at least one');
    await expect(repo.recipes.save({ ...recipe, servings: 0 })).rejects.toThrow('At least 1 serving');
  });

  it('records favourites and every write in the sync outbox', async () => {
    const { ctx } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    await repo.favorites.set(chicken, true);
    await repo.favorites.set(chicken, true);
    expect(await repo.favorites.list()).toHaveLength(1);
    await repo.favorites.set(chicken, false);
    expect(await repo.favorites.list()).toHaveLength(0);
    expect((await outbox(ctx)).map((o) => o.table_name)).toEqual(['food_favorites']);
  });

  it('caches provider foods for offline use and prunes old ones', async () => {
    const { ctx, clock } = await createTestContext();
    const repo = createNutritionRepository(ctx);
    const item = (n: number) => ({
      id: `usda:${n}`,
      source: 'usda' as const,
      sourceId: String(n),
      name: `Food ${n}`,
      baseUnit: 'g' as const,
      nutrientsPer100: {},
      servings: [{ id: '100g', label: '100 g', amount: 100 }],
      defaultServingId: '100g',
    });
    for (let batch = 0; batch < 6; batch++) {
      clock.advance(1000);
      await repo.foodCache.remember(Array.from({ length: 100 }, (_, i) => item(batch * 100 + i)));
    }
    await repo.foodCache.remember([{ ...item(1), id: 'evil:1' }]);
    expect(await repo.foodCache.get('usda:599')).not.toBeNull();
    expect(await repo.foodCache.get('usda:0')).toBeNull();
    expect(await repo.foodCache.get('evil:1')).toBeNull();
    const count = await ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM food_cache');
    expect(count?.n).toBe(500);
  });
});

describe('data isolation between accounts on one device', () => {
  it('never returns another user’s records', async () => {
    const { ctx } = await createTestContext('11111111-1111-4111-8111-111111111111');
    const other = { ...ctx, userId: '22222222-2222-4222-8222-222222222222' };
    await createNutritionRepository(ctx).diary.add({ dayKey: day('2026-12-16'), mealKey: 'lunch', food: foodSnapshot(), quantity: 1 });
    expect(await createNutritionRepository(other).diary.listDay(day('2026-12-16'))).toEqual([]);
  });
});
