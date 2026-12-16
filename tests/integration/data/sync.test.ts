/**
 * @jest-environment node
 */
import { createNutritionRepository } from '@/features/nutrition/repository';
import { createProfileRepository } from '@/features/profile/repository';
import { createDefaultProfile } from '@/features/profile/types';
import { createWorkoutsRepository } from '@/features/workouts/repository';
import { createRepoContext } from '@/services/data/context';
import { createSyncEngine, type SyncEngine } from '@/services/sync/engine';
import { writeRecord } from '@/services/sync/local-store';
import { profilesTable, type SyncTableName } from '@/services/sync/tables';
import type { DayKey } from '@/utils/dates';

import { createTestDatabase, sequentialIds, testClock } from '../../helpers/db';
import { doneSet, foodSnapshot, session, sessionExercise } from '../../helpers/factories';
import { FakeServer } from '../../helpers/fake-server';

const USER = '11111111-1111-4111-8111-111111111111';
const DAY = '2026-12-16' as DayKey;

async function device(server: FakeServer, options: { start?: string; config?: Parameters<typeof createSyncEngine>[0]['config'] } = {}) {
  const db = await createTestDatabase();
  const clock = testClock(options.start);
  const ctx = createRepoContext(db, USER, { now: clock.now, createId: sequentialIds() });
  const changed: SyncTableName[][] = [];
  const engine: SyncEngine = createSyncEngine({
    db,
    remote: server.remoteFor(USER),
    userId: USER,
    onTablesChanged: (t) => changed.push(t),
    config: options.config,
  });
  return {
    db,
    clock,
    ctx,
    engine,
    changed,
    nutrition: createNutritionRepository(ctx),
    workouts: createWorkoutsRepository(ctx),
    profile: createProfileRepository(ctx),
  };
}

const chicken = foodSnapshot();

describe('sync engine', () => {
  it('pushes local changes and pulls them on another device', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    const tablet = await device(server);

    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 2 });
    await phone.nutrition.water.add(DAY, 500);
    const report = await phone.engine.sync();
    expect(report).toMatchObject({ status: 'synced', pushed: 2, rejected: 0 });
    expect(await phone.engine.pendingCount()).toBe(0);

    const pulled = await tablet.engine.sync();
    expect(pulled.status).toBe('synced');
    expect(pulled.changedTables.sort()).toEqual(['diary_entries', 'water_logs']);
    expect(tablet.changed).toHaveLength(1);
    const remoteCopy = await tablet.nutrition.diary.listDay(DAY);
    expect(remoteCopy).toEqual([entry]);
    expect(await tablet.nutrition.water.totalForDay(DAY)).toBe(500);
  });

  it('pushes custom data before the records that depend on it', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await phone.workouts.saveCompletedSession(session([sessionExercise('push-up', [doneSet(null, 10)])]));
    await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    await phone.ctx.db.transaction((tx) => writeRecord(tx, profilesTable, USER, createDefaultProfile(USER, '2026-12-16T09:00:00.000Z')));
    await phone.engine.sync();
    expect(server.upsertCalls.map((c) => c.table)).toEqual(['profiles', 'workout_sessions', 'diary_entries']);
  });

  it('resolves conflicting edits with last write wins on every device', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    const tablet = await device(server);
    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    await phone.engine.sync();
    await tablet.engine.sync();

    // Both edit offline; the tablet edits later.
    phone.clock.advance(60_000);
    await phone.nutrition.diary.update(entry.id, { quantity: 2 });
    tablet.clock.advance(120_000);
    await tablet.nutrition.diary.update(entry.id, { quantity: 3 });

    await tablet.engine.sync();
    await phone.engine.sync(); // phone's older edit loses
    await tablet.engine.sync();

    const [onPhone] = await phone.nutrition.diary.listDay(DAY);
    const [onTablet] = await tablet.nutrition.diary.listDay(DAY);
    expect(onPhone?.quantity).toBe(3);
    expect(onTablet?.quantity).toBe(3);
    expect(await phone.engine.pendingCount()).toBe(0);
  });

  it('propagates deletions as tombstones', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    const tablet = await device(server);
    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    await phone.engine.sync();
    await tablet.engine.sync();
    phone.clock.advance(1000);
    await phone.nutrition.diary.remove(entry.id);
    await phone.engine.sync();
    await tablet.engine.sync();
    expect(await tablet.nutrition.diary.listDay(DAY)).toEqual([]);
  });

  it('adopts the server time when the device clock runs far ahead, without looping', async () => {
    const server = new FakeServer();
    const phone = await device(server, { start: '2027-06-01T00:00:00.000Z' });
    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    const report = await phone.engine.sync();
    expect(report.status).toBe('synced');
    expect(server.upsertCalls).toHaveLength(1);
    const [local] = await phone.nutrition.diary.listDay(DAY);
    expect(local?.updatedAt).toBe('2026-12-16T12:00:00.000Z');
    expect(local?.id).toBe(entry.id);
    expect(await phone.engine.pendingCount()).toBe(0);
  });

  it('keeps a change queued if it was edited while being pushed', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    const remote = server.remoteFor(USER);
    let edits = 0;
    const engine = createSyncEngine({
      db: phone.db,
      userId: USER,
      remote: {
        ...remote,
        async upsert(table, rows) {
          const stored = await remote.upsert(table, rows);
          if (table === 'diary_entries' && edits === 0) {
            edits += 1;
            phone.clock.advance(1000);
            await phone.nutrition.diary.update(entry.id, { quantity: 5 });
          }
          return stored;
        },
      },
    });
    await engine.sync();
    const [stored] = [...server.tables.get('diary_entries')!.values()];
    expect(Number(stored!.quantity)).toBe(5); // the follow-up edit was pushed in the same run
    expect(await engine.pendingCount()).toBe(0);
  });

  it('stops after a bounded number of batches when a record changes during every push', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    const entry = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    const remote = server.remoteFor(USER);
    let pushes = 0;
    const engine = createSyncEngine({
      db: phone.db,
      userId: USER,
      config: { maxBatchesPerRun: 5 },
      remote: {
        ...remote,
        async upsert(table, rows) {
          const stored = await remote.upsert(table, rows);
          if (table === 'diary_entries') {
            pushes += 1;
            phone.clock.advance(1000);
            await phone.nutrition.diary.update(entry.id, { quantity: 1 + pushes });
          }
          return stored;
        },
      },
    });
    const report = await engine.sync();
    expect(report.status).toBe('synced');
    expect(pushes).toBe(5);
    expect(await engine.pendingCount()).toBe(1); // the latest edit waits for the next run
  });

  it('parks records the server keeps rejecting without blocking the rest', async () => {
    const server = new FakeServer();
    const phone = await device(server, { config: { maxAttempts: 2 } });
    const bad = await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: chicken, quantity: 1 });
    await phone.nutrition.diary.add({ dayKey: DAY, mealKey: 'dinner', food: chicken, quantity: 1 });
    server.rejectWhen = (table, row) => table === 'diary_entries' && row.id === bad.id;

    const first = await phone.engine.sync();
    expect(first).toMatchObject({ status: 'synced', pushed: 1, rejected: 1 });
    expect(server.tables.get('diary_entries')?.size).toBe(1);
    await phone.engine.sync();
    expect(await phone.engine.rejectedChanges()).toEqual([
      expect.objectContaining({ table: 'diary_entries', rowId: bad.id }),
    ]);
    expect(await phone.engine.pendingCount()).toBe(0);

    await phone.engine.discardRejected();
    expect((await phone.nutrition.diary.listDay(DAY)).map((e) => e.mealKey)).toEqual(['dinner']);
    await phone.engine.sync();
    expect((await phone.nutrition.diary.listDay(DAY)).map((e) => e.mealKey)).toEqual(['dinner']);
  });

  it('reports offline and keeps everything queued when the network fails', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await phone.nutrition.water.add(DAY, 250);
    server.failure = { kind: 'network', times: 1 };
    expect((await phone.engine.sync()).status).toBe('offline');
    expect(await phone.engine.pendingCount()).toBe(1);
    expect((await phone.engine.sync()).status).toBe('synced');
    expect(await phone.engine.pendingCount()).toBe(0);
  });

  it('asks for sign-in when the session is no longer valid', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await phone.nutrition.water.add(DAY, 250);
    server.failure = { kind: 'auth', times: 1 };
    expect((await phone.engine.sync()).status).toBe('auth_required');
    expect(await phone.engine.pendingCount()).toBe(1);
  });

  it('shares one run between concurrent sync calls', async () => {
    const server = new FakeServer();
    const phone = await device(server);
    await phone.nutrition.water.add(DAY, 250);
    const [a, b] = await Promise.all([phone.engine.sync(), phone.engine.sync()]);
    expect(a).toBe(b);
    expect(server.upsertCalls).toHaveLength(1);
  });

  it('pulls large histories in pages and resumes from the cursor', async () => {
    const server = new FakeServer();
    const phone = await device(server, { config: { pushBatchSize: 7 } });
    for (let i = 0; i < 25; i++) await phone.nutrition.water.add(DAY, 100);
    await phone.engine.sync();
    expect(server.upsertCalls.length).toBe(4);

    const tablet = await device(server, { config: { pullPageSize: 10 } });
    const report = await tablet.engine.sync();
    expect(report.pulled).toBe(25);
    expect(await tablet.nutrition.water.totalForDay(DAY)).toBe(2500);
    const again = await tablet.engine.sync();
    expect(again.pulled).toBe(0);
  });

  it('does not skip rows that share a server timestamp across a page boundary', async () => {
    const server = new FakeServer();
    // Five rows written in the same microsecond (possible with concurrent transactions).
    const stamp = '2026-12-16T09:00:00.000001+00:00';
    for (let i = 0; i < 5; i++) {
      server.injectRow(
        'water_logs',
        { id: `00000000-0000-4000-8000-00000000000${i}`, user_id: USER, day: DAY, amount_ml: 100, logged_at: '2026-12-16T09:00:00.000Z', created_at: '2026-12-16T09:00:00.000Z', updated_at: '2026-12-16T09:00:00.000Z', deleted_at: null },
        stamp,
      );
    }
    const tablet = await device(server, { config: { pullPageSize: 2 } });
    const report = await tablet.engine.sync();
    expect(report.pulled).toBe(5);
    expect(await tablet.nutrition.water.totalForDay(DAY)).toBe(500);
  });

  it('still receives a row that committed late with an older server timestamp', async () => {
    const server = new FakeServer();
    const tablet = await device(server);
    await tablet.engine.sync();
    const phone = await device(server);
    await phone.nutrition.water.add(DAY, 300);
    await phone.engine.sync();
    await tablet.engine.sync();

    // Another transaction commits now but carries a timestamp from 30 s before the cursor.
    const cursor = await tablet.db.get<{ cursor: string }>("SELECT cursor FROM sync_cursors WHERE table_name = 'water_logs'");
    const late = new Date(Date.parse(cursor!.cursor) - 30_000).toISOString();
    server.injectRow(
      'water_logs',
      {
        id: '99999999-0000-4000-8000-000000000001',
        user_id: USER,
        day: DAY,
        amount_ml: 700,
        logged_at: late,
        created_at: late,
        updated_at: late,
        deleted_at: null,
      },
      late,
    );
    await tablet.engine.sync();
    expect(await tablet.nutrition.water.totalForDay(DAY)).toBe(1000);
  });

  it('skips malformed rows from the server instead of failing', async () => {
    const server = new FakeServer();
    server.injectRow('diary_entries', { id: 'x', user_id: USER, food: 'not an object', updated_at: '2026-12-16T09:00:00Z' });
    server.injectRow('water_logs', { id: 'y', user_id: USER, amount_ml: -5, updated_at: '2026-12-16T09:00:00Z' });
    const tablet = await device(server);
    const report = await tablet.engine.sync();
    expect(report.status).toBe('synced');
    expect(report.pulled).toBe(0);
  });

  it('never applies rows that belong to another user', async () => {
    const server = new FakeServer();
    server.injectRow('water_logs', {
      id: '99999999-0000-4000-8000-000000000002',
      user_id: '22222222-2222-4222-8222-222222222222',
      day: DAY,
      amount_ml: 400,
      updated_at: '2026-12-16T09:00:00Z',
    });
    const tablet = await device(server);
    await tablet.engine.sync();
    expect(await tablet.nutrition.water.totalForDay(DAY)).toBe(0);
  });
});
