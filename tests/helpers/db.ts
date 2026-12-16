import initSqlJs, { type SqlJsStatic } from 'sql.js';

import { createRepoContext, type RepoContext } from '@/services/data/context';
import { createDatabase } from '@/services/database/database';
import { migrateLocalDatabase } from '@/services/database/migrations';
import { createSqlJsDriver } from '@/services/database/sqljs-driver';
import type { SqlDatabase } from '@/services/database/types';

let sqlPromise: Promise<SqlJsStatic> | null = null;

export function loadSqlJs(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs();
  return sqlPromise;
}

export async function createTestDatabase(): Promise<SqlDatabase> {
  const db = createDatabase(createSqlJsDriver(await loadSqlJs()));
  await migrateLocalDatabase(db);
  return db;
}

/** A controllable clock for deterministic timestamps. */
export function testClock(startIso = '2026-12-16T09:00:00.000Z') {
  let ms = Date.parse(startIso);
  return {
    now: () => new Date(ms),
    advance(milliseconds: number) {
      ms += milliseconds;
    },
    set(iso: string) {
      ms = Date.parse(iso);
    },
  };
}

let counter = 0;
export function sequentialIds(): () => string {
  return () => {
    counter += 1;
    const hex = counter.toString(16).padStart(12, '0');
    return `00000000-0000-4000-8000-${hex}`;
  };
}

export async function createTestContext(userId = '11111111-1111-4111-8111-111111111111', overrides: Partial<RepoContext> = {}) {
  const db = await createTestDatabase();
  const clock = testClock();
  const ctx = createRepoContext(db, userId, { now: clock.now, createId: sequentialIds(), ...overrides });
  return { db, clock, ctx };
}
