import type { SQLiteDatabase } from 'expo-sqlite';

import type { RawSqlDriver, SqlParam } from '@/services/database/types';

/** A driver backed by expo-sqlite (native SQLite on iOS and Android). */
export function createExpoSqliteDriver(db: SQLiteDatabase): RawSqlDriver {
  return {
    exec: (sql) => db.execAsync(sql),
    async run(sql, params) {
      const result = await db.runAsync(sql, params as SqlParam[]);
      return { changes: result.changes };
    },
    all: <T>(sql: string, params: readonly SqlParam[]) => db.getAllAsync<T>(sql, params as SqlParam[]),
    close: () => db.closeAsync(),
  };
}
