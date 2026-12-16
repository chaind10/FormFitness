import type { Database, SqlJsStatic } from 'sql.js';

import type { RawSqlDriver, SqlParam } from '@/services/database/types';

/**
 * A driver backed by sql.js (SQLite compiled to WebAssembly). Used on web and in tests.
 * The database lives in memory; `onChange` is called after each committed write so the caller can
 * schedule persistence (exporting is expensive, so it is left to the caller to debounce).
 */
export function createSqlJsDriver(
  SQL: SqlJsStatic,
  options: { data?: Uint8Array | null; onChange?: () => void } = {},
): RawSqlDriver & { export(): Uint8Array } {
  const db: Database = options.data ? new SQL.Database(options.data) : new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');
  let inTransaction = false;

  return {
    async exec(sql) {
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('BEGIN')) inTransaction = true;
      if (upper === 'COMMIT' || upper === 'ROLLBACK') inTransaction = false;
      db.exec(sql);
    },
    async run(sql, params) {
      db.run(sql, params as SqlParam[]);
      return { changes: db.getRowsModified() };
    },
    async all<T>(sql: string, params: readonly SqlParam[]) {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(params as SqlParam[]);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
    async close() {
      db.close();
    },
    afterWrite() {
      if (!inTransaction) options.onChange?.();
    },
    export() {
      return db.export();
    },
  };
}
