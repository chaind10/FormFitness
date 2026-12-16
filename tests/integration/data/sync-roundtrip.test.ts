/**
 * Every synced table survives the trip phone → server → tablet unchanged: each record is written
 * with every optional field filled, pushed through the server mapping, pulled on a second device
 * and compared document for document. A field missing from either direction of the mapping would
 * be lost silently, so this guards all of them at once.
 */
import { createExercisesRepository } from '@/features/exercises/repository';
import { createTargetsRepository } from '@/features/goals/repository';
import { createNutritionRepository } from '@/features/nutrition/repository';
import { createProfileRepository } from '@/features/profile/repository';
import { createMeasurementsRepository } from '@/features/progress/repository';
import { createWorkoutsRepository } from '@/features/workouts/repository';
import { createRepoContext } from '@/services/data/context';
import type { SqlDatabase } from '@/services/database/types';
import { createSyncEngine } from '@/services/sync/engine';
import { SYNC_TABLE_NAMES, type SyncTableName } from '@/services/sync/tables';
import type { DayKey } from '@/utils/dates';

import { createTestDatabase, sequentialIds, testClock } from '../../helpers/db';
import { doneSet, foodSnapshot, session, sessionExercise, snapshot } from '../../helpers/factories';
import { FakeServer } from '../../helpers/fake-server';

const USER = '11111111-1111-4111-8111-111111111111';
const DAY = '2026-12-16' as DayKey;

async function device(server: FakeServer) {
  const db = await createTestDatabase();
  const clock = testClock();
  const ctx = createRepoContext(db, USER, { now: clock.now, createId: sequentialIds() });
  const engine = createSyncEngine({ db, remote: server.remoteFor(USER), userId: USER });
  return {
    db,
    clock,
    engine,
    profile: createProfileRepository(ctx),
    targets: createTargetsRepository(ctx),
    measurements: createMeasurementsRepository(ctx),
    exercises: createExercisesRepository(ctx),
    workouts: createWorkoutsRepository(ctx),
    nutrition: createNutritionRepository(ctx),
  };
}

async function docs(db: SqlDatabase, table: SyncTableName) {
  return db.all<{ id: string; doc: string; deleted_at: string | null }>(`SELECT id, doc, deleted_at FROM ${table} ORDER BY id`);
}

async function fillEveryTable(phone: Awaited<ReturnType<typeof device>>) {
  await phone.profile.ensureLocal();
  await phone.profile.update({
    displayName: 'Sam Rivera',
    dateOfBirth: '1990-05-17',
    sex: 'female',
    heightCm: 168.5,
    unitSystem: 'imperial',
    activityLevel: 'moderate',
    experienceLevel: 'intermediate',
    equipment: ['barbell', 'dumbbell', 'pull_up_bar'],
    trainingDaysPerWeek: 4,
    dietaryPreferences: ['pescatarian', 'dairy_free'],
    allergies: ['peanuts', 'sesame'],
    limitations: 'Left knee: no deep lunges.',
    primaryGoal: 'build_muscle',
    secondaryGoals: ['improve_fitness'],
    goalPace: 'moderate',
    weekStartsOn: 0,
    theme: 'light',
    hapticsEnabled: false,
    autoStartRestTimer: false,
    defaultRestSeconds: 150,
    mealSlots: [
      { key: 'breakfast', name: 'Breakfast' },
      { key: 'pre_workout', name: 'Pre-workout' },
      { key: 'dinner', name: 'Dinner' },
    ],
    dashboardWidgets: [
      { key: 'weekly_goal', enabled: true },
      { key: 'personal_records', enabled: false },
    ],
    notifications: {
      restTimer: false,
      workoutReminders: true,
      hydrationReminders: true,
      mealReminders: true,
      weeklySummary: false,
      workoutReminderTime: '06:45',
      mealReminderTime: '21:15',
    },
    privacy: { hideWeight: true, hideCalories: true } as never,
    onboardingCompletedAt: '2026-12-01T10:00:00.000Z',
  });

  await phone.targets.save({
    effectiveFrom: '2026-12-01',
    primaryGoal: 'build_muscle',
    goalPace: 'gentle',
    caloriesKcal: 2600,
    proteinG: 150,
    carbsG: 300,
    fatG: 80,
    waterMl: 2800,
    workoutsPerWeek: 4,
    trackCalories: true,
    trackMacros: false,
    trackWater: true,
  });

  await phone.measurements.save({ dayKey: '2026-12-14', weightKg: 79.6, bodyFatPct: 18.5, waistCm: 84.2, notes: 'Morning, after coffee' });

  const custom = await phone.exercises.saveCustom({
    name: 'Landmine Press',
    description: 'Half-kneeling.',
    instructions: ['Brace.', 'Press the bar up and forward.'],
    primaryMuscles: ['front_delts'],
    secondaryMuscles: ['triceps'],
    equipment: ['barbell'],
    difficulty: 'intermediate',
    movementPattern: 'vertical_push',
    category: 'strength',
    trackingType: 'weight_reps',
  });
  await phone.exercises.setFavorite('push-up', true);
  await phone.exercises.setFavorite(custom.id, true);

  const routine = await phone.workouts.saveRoutine({
    name: 'Upper A',
    notes: 'Keep rests honest.',
    scheduledWeekdays: [1, 4],
    exercises: [
      {
        id: 're-1',
        exerciseId: 'barbell-bench-press',
        snapshot: snapshot('barbell-bench-press'),
        supersetGroup: 1,
        restSeconds: 120,
        notes: 'Pause on the chest',
        targets: [
          { setType: 'warmup', repsMin: 10, repsMax: 10, weightKg: 40, durationSeconds: null, distanceM: null },
          { setType: 'working', repsMin: 6, repsMax: 10, weightKg: 60, durationSeconds: null, distanceM: null },
        ],
      },
    ],
  });

  await phone.workouts.saveCompletedSession(
    session([sessionExercise('barbell-bench-press', [doneSet(60, 8), doneSet(62.5, 6)], { notes: 'Felt strong', supersetGroup: 2 })], {
      id: 'aaaaaaaa-0000-4000-8000-000000000001',
      routineId: routine.id,
      notes: 'Good session',
      rating: 4,
      bodyweightKg: 79.6,
    }),
  );

  const food = await phone.nutrition.customFoods.save({
    name: 'Protein bar',
    brand: 'Acme',
    barcode: '036000291452',
    baseUnit: 'g',
    servingLabel: '1 bar',
    servingAmount: 60,
    energyKcal: 220,
    proteinG: 20,
    carbsG: 22,
    fatG: 7,
    fiberG: 3,
    sugarsG: 3,
    saturatedFatG: 2.5,
    sodiumMg: 180,
  });
  const chicken = foodSnapshot();
  await phone.nutrition.favorites.set(chicken, true);
  await phone.nutrition.recipes.save({
    name: 'Chicken rice',
    servings: 2,
    cookedWeightG: 640,
    instructions: 'Cook the rice.\nSlice the chicken.',
    ingredients: [{ food: chicken, quantity: 2, amount: 200 }],
  });
  await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'pre_workout', food: chicken, quantity: 1.5 });
  await phone.nutrition.diary.add({
    dayKey: DAY,
    mealKey: 'dinner',
    food: { ...chicken, foodId: `custom:${food.id}`, source: 'custom', name: 'Protein bar', brand: 'Acme', servingId: 'serving', servingLabel: '1 bar', servingAmount: 60 },
    quantity: 1,
  });
  await phone.nutrition.water.add(DAY, 500);
}

describe('sync round trip', () => {
  it('brings every table to a second device unchanged', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await fillEveryTable(phone);
    const pushed = await phone.engine.sync();
    expect(pushed.status).toBe('synced');
    expect(pushed.rejected).toBe(0);

    const tablet = await device(server);
    const pulled = await tablet.engine.sync();
    expect(pulled.status).toBe('synced');

    for (const table of SYNC_TABLE_NAMES) {
      const mine = await docs(phone.db, table);
      expect({ table, hasRows: mine.length > 0 }).toEqual({ table, hasRows: true });
      const theirs = await docs(tablet.db, table);
      // Compare parsed documents so key order in the stored JSON doesn't matter.
      expect({ table, rows: theirs.map((r) => ({ ...r, doc: JSON.parse(r.doc) })) }).toEqual({ table, rows: mine.map((r) => ({ ...r, doc: JSON.parse(r.doc) })) });
    }
  });

  it('carries deletions to the other device', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await fillEveryTable(phone);
    await phone.engine.sync();
    const tablet = await device(server);
    await tablet.engine.sync();

    phone.clock.advance(60_000);
    const [entry] = await phone.nutrition.diary.listDay(DAY);
    await phone.nutrition.diary.remove(entry!.id);
    const [measurement] = await phone.measurements.list();
    await phone.measurements.remove(measurement!.id);
    await phone.engine.sync();
    await tablet.engine.sync();

    expect((await tablet.nutrition.diary.listDay(DAY)).map((e) => e.id)).not.toContain(entry!.id);
    expect(await tablet.measurements.list()).toEqual([]);
  });

  it('keeps the hide-calories and hide-weight choices on every device', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await fillEveryTable(phone);
    await phone.engine.sync();
    const tablet = await device(server);
    await tablet.engine.sync();
    const profile = await tablet.profile.get();
    expect(profile?.privacy).toMatchObject({ hideWeight: true, hideCalories: true });
  });

  it('cleans a damaged or hostile profile row from the server', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await fillEveryTable(phone);
    await phone.engine.sync();
    const row = server.tables.get('profiles')!.get(USER)!;
    server.injectRow('profiles', {
      ...row,
      updated_at: '2026-12-16T10:00:00.000Z',
      meal_slots: [
        { key: 'breakfast', name: 'Breakfast' },
        { key: 'breakfast', name: 'Second breakfast' },
        { key: 'Bad Key', name: 'x' },
        { key: 'lunch', name: '\u202e\u200b' },
        { key: 'supper', name: 'Sup\u202eper' },
        ...Array.from({ length: 20 }, (_, i) => ({ key: `extra_${i}`, name: `Extra ${i}` })),
      ],
      dashboard_widgets: [
        { key: 'weekly_goal', enabled: true },
        { key: 'weekly_goal', enabled: false },
        { key: 'not_a_widget', enabled: true },
        { key: 'steps', enabled: 'yes' },
      ],
    });
    const tablet = await device(server);
    await tablet.engine.sync();
    const profile = (await tablet.profile.get())!;
    expect(profile.mealSlots.map((m) => m.key)).toEqual(['breakfast', 'supper', 'extra_0', 'extra_1', 'extra_2', 'extra_3', 'extra_4', 'extra_5']);
    expect(profile.mealSlots[1]!.name).toBe('Supper');
    const keys = profile.dashboardWidgets.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain('not_a_widget');
    expect(profile.dashboardWidgets.slice(0, 2)).toEqual([
      { key: 'weekly_goal', enabled: true },
      { key: 'steps', enabled: false },
    ]);
  });
});
