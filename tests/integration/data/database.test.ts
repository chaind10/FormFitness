/**
 * @jest-environment node
 */
import { createDatabase } from '@/services/database/database';
import { LOCAL_MIGRATIONS, migrateLocalDatabase, splitStatements } from '@/services/database/migrations';
import { createSqlJsDriver } from '@/services/database/sqljs-driver';

import { createTestDatabase, loadSqlJs } from '../../helpers/db';

describe('database wrapper', () => {
  it('rolls back every change when a transaction fails', async () => {
    const db = await createTestDatabase();
    await db.run("INSERT INTO kv (key, value) VALUES ('a', '1')");
    await expect(
      db.transaction(async (tx) => {
        await tx.run("UPDATE kv SET value = '2' WHERE key = 'a'");
        await tx.run("INSERT INTO kv (key, value) VALUES ('b', '1')");
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.all('SELECT key, value FROM kv ORDER BY key')).toEqual([{ key: 'a', value: '1' }]);
  });

  it('never lets other statements interleave with a transaction', async () => {
    const db = await createTestDatabase();
    const order: string[] = [];
    const tx = db.transaction(async (t) => {
      order.push('tx-start');
      await new Promise((r) => setTimeout(r, 10));
      await t.run("INSERT INTO kv (key, value) VALUES ('k', 'tx')");
      order.push('tx-end');
    });
    const outside = db.run("INSERT OR REPLACE INTO kv (key, value) VALUES ('k', 'outside')").then(() => order.push('outside'));
    await Promise.all([tx, outside]);
    expect(order).toEqual(['tx-start', 'tx-end', 'outside']);
    expect(await db.get('SELECT value FROM kv WHERE key = ?', ['k'])).toEqual({ value: 'outside' });
  });

  it('binds parameters instead of interpolating them', async () => {
    const db = await createTestDatabase();
    const evil = "x'); DROP TABLE kv; --";
    await db.run('INSERT INTO kv (key, value) VALUES (?, ?)', [evil, evil]);
    expect(await db.get('SELECT value FROM kv WHERE key = ?', [evil])).toEqual({ value: evil });
    expect(await db.get("SELECT name FROM sqlite_master WHERE name = 'kv'")).toEqual({ name: 'kv' });
  });

  it('refuses to work after closing', async () => {
    const db = await createTestDatabase();
    await db.close();
    await expect(db.get('SELECT 1')).rejects.toThrow('closed');
    await expect(db.close()).resolves.toBeUndefined();
  });

  it('keeps working after a failed statement', async () => {
    const db = await createTestDatabase();
    await expect(db.run('INSERT INTO nope VALUES (1)')).rejects.toThrow();
    await expect(db.get('SELECT 1 AS one')).resolves.toEqual({ one: 1 });
  });
});

describe('local migrations', () => {
  it('applies every migration once and records the version', async () => {
    const db = await createTestDatabase();
    expect(await db.get('PRAGMA user_version')).toEqual({ user_version: LOCAL_MIGRATIONS.length });
    await expect(migrateLocalDatabase(db)).resolves.toBe(LOCAL_MIGRATIONS.length);
  });

  it('refuses data from a newer app version', async () => {
    const db = createDatabase(createSqlJsDriver(await loadSqlJs()));
    await db.run(`PRAGMA user_version = ${LOCAL_MIGRATIONS.length + 1}`);
    await expect(migrateLocalDatabase(db)).rejects.toThrow('newer version');
  });

  it('splits statements without empty fragments', () => {
    expect(splitStatements(' CREATE TABLE a (x INT); ;\n CREATE TABLE b (y INT);  ')).toEqual([
      'CREATE TABLE a (x INT)',
      'CREATE TABLE b (y INT)',
    ]);
  });
});
