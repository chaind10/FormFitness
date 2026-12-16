import { Mutex } from '@/services/database/mutex';
import type { RawSqlDriver, RunResult, SqlDatabase, SqlExecutor, SqlParam } from '@/services/database/types';

const WRITE_RE = /^\s*(insert|update|delete|replace|create|drop|alter|pragma\s+\w+\s*=)/i;

/**
 * Wraps a platform driver with a lock so statements and transactions never interleave.
 * Nested `transaction` calls are not supported (use the provided executor instead).
 */
export function createDatabase(driver: RawSqlDriver): SqlDatabase {
  const mutex = new Mutex();
  let closed = false;

  const ensureOpen = () => {
    if (closed) throw new Error('The database is closed.');
  };

  const direct: SqlExecutor = {
    run: (sql, params = []) => driver.run(sql, params),
    all: (sql, params = []) => driver.all(sql, params),
    get: async <T>(sql: string, params: readonly SqlParam[] = []) => (await driver.all<T>(sql, params))[0] ?? null,
  };

  return {
    async exec(sql) {
      ensureOpen();
      await mutex.runExclusive(async () => {
        await driver.exec(sql);
        driver.afterWrite?.();
      });
    },
    async run(sql, params = []): Promise<RunResult> {
      ensureOpen();
      return mutex.runExclusive(async () => {
        const result = await driver.run(sql, params);
        if (WRITE_RE.test(sql)) driver.afterWrite?.();
        return result;
      });
    },
    async all<T>(sql: string, params: readonly SqlParam[] = []) {
      ensureOpen();
      return mutex.runExclusive(() => driver.all<T>(sql, params));
    },
    async get<T>(sql: string, params: readonly SqlParam[] = []) {
      ensureOpen();
      return mutex.runExclusive(() => direct.get<T>(sql, params));
    },
    async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      ensureOpen();
      return mutex.runExclusive(async () => {
        await driver.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(direct);
          await driver.exec('COMMIT');
          driver.afterWrite?.();
          return result;
        } catch (error) {
          await driver.exec('ROLLBACK').catch(() => undefined);
          throw error;
        }
      });
    },
    async close() {
      if (closed) return;
      await mutex.runExclusive(async () => {
        closed = true;
        await driver.close();
      });
    },
  };
}
