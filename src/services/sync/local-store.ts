/**
 * Generic storage for synced records. Repositories build on these helpers; table and column names
 * always come from the static registry, and every value is bound as a parameter.
 */
import type { SqlExecutor, SqlParam } from '@/services/database/types';
import type { SyncEntity, SyncTable, SyncTableName } from '@/services/sync/tables';

export interface StoredRow {
  id: string;
  doc: string;
  updated_at: string;
  deleted_at: string | null;
}

/** A modification time that always moves forward, even if the device clock goes backwards. */
export function nextUpdatedAt(previous: string | null | undefined, now: Date = new Date()): string {
  const nowMs = now.getTime();
  const prevMs = previous ? Date.parse(previous) : Number.NaN;
  return new Date(Number.isFinite(prevMs) && prevMs >= nowMs ? prevMs + 1 : nowMs).toISOString();
}

export function parseDoc<T>(row: Pick<StoredRow, 'doc'>): T | null {
  try {
    return JSON.parse(row.doc) as T;
  } catch {
    return null;
  }
}

export async function enqueue(tx: SqlExecutor, table: SyncTableName, rowId: string, now: string): Promise<void> {
  await tx.run(
    `INSERT INTO outbox (table_name, row_id, queued_at) VALUES (?, ?, ?)
     ON CONFLICT (table_name, row_id) DO UPDATE SET queued_at = excluded.queued_at, attempts = 0, rejected = 0, last_error = NULL`,
    [table, rowId, now],
  );
}

/** Inserts or replaces a record. `enqueue: false` is used when applying data received from the server. */
export async function writeRecord<T extends SyncEntity>(
  tx: SqlExecutor,
  table: SyncTable<T>,
  userId: string,
  entity: T,
  options: { deletedAt?: string | null; enqueue?: boolean } = {},
): Promise<void> {
  const extra = Object.entries(table.columns);
  const columns = ['id', 'user_id', 'doc', 'updated_at', 'deleted_at', ...extra.map(([name]) => name)];
  const values: SqlParam[] = [
    entity.id,
    userId,
    JSON.stringify(entity),
    entity.updatedAt,
    options.deletedAt ?? null,
    ...extra.map(([, read]) => read(entity)),
  ];
  await tx.run(
    `INSERT OR REPLACE INTO ${table.name} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  );
  if (options.enqueue !== false) await enqueue(tx, table.name, entity.id, entity.updatedAt);
}

export async function readRecord<T extends SyncEntity>(
  db: SqlExecutor,
  table: SyncTable<T>,
  userId: string,
  id: string,
  options: { includeDeleted?: boolean } = {},
): Promise<T | null> {
  const row = await db.get<StoredRow>(
    `SELECT id, doc, updated_at, deleted_at FROM ${table.name} WHERE id = ? AND user_id = ?${
      options.includeDeleted ? '' : ' AND deleted_at IS NULL'
    }`,
    [id, userId],
  );
  return row ? parseDoc<T>(row) : null;
}

/**
 * Lists live records. `where` and `orderBy` are SQL fragments written by repository code (never
 * user input); values go in `params`.
 */
export async function listRecords<T extends SyncEntity>(
  db: SqlExecutor,
  table: SyncTable<T>,
  userId: string,
  query: { where?: string; params?: readonly SqlParam[]; orderBy?: string; limit?: number } = {},
): Promise<T[]> {
  const where = query.where ? ` AND (${query.where})` : '';
  const order = query.orderBy ? ` ORDER BY ${query.orderBy}` : '';
  const limit = query.limit ? ` LIMIT ${Math.max(1, Math.floor(query.limit))}` : '';
  const rows = await db.all<StoredRow>(
    `SELECT id, doc, updated_at, deleted_at FROM ${table.name} WHERE user_id = ? AND deleted_at IS NULL${where}${order}${limit}`,
    [userId, ...(query.params ?? [])],
  );
  return rows.map((r) => parseDoc<T>(r)).filter((r): r is T => r !== null);
}

/** Marks a record deleted (a tombstone that syncs). Returns false if it did not exist. */
export async function softDeleteRecord<T extends SyncEntity>(
  tx: SqlExecutor,
  table: SyncTable<T>,
  userId: string,
  id: string,
  now: Date = new Date(),
): Promise<boolean> {
  const existing = await readRecord(tx, table, userId, id);
  if (!existing) return false;
  const updatedAt = nextUpdatedAt(existing.updatedAt, now);
  await writeRecord(tx, table, userId, { ...existing, updatedAt }, { deletedAt: updatedAt });
  return true;
}
