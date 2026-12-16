/**
 * Two-way sync between the on-device database and the server.
 *
 * - Push: every local change is recorded in the `outbox`. Records are upserted in dependency order;
 *   the server keeps whichever version has the newer `updated_at` (last write wins) and returns
 *   what it stored, so a device that lost a conflict adopts the winning version immediately.
 * - Pull: each table is read incrementally by `server_updated_at`, with a short overlap window so a
 *   slow concurrent transaction can never be skipped. Applying a row is idempotent.
 * - A record the server rejects (it fails validation) is retried a few times, then parked so it
 *   cannot block everything else; the app can show and discard parked changes.
 */
import type { SqlDatabase } from '@/services/database/types';
import type { Row } from '@/services/sync/coerce';
import { parseDoc, type StoredRow, writeRecord } from '@/services/sync/local-store';
import { SYNC_TABLE_NAMES, SYNC_TABLES, type SyncEntity, type SyncTableName } from '@/services/sync/tables';

export type SyncErrorKind = 'network' | 'auth' | 'rejected' | 'server';

export class SyncError extends Error {
  readonly kind: SyncErrorKind;
  constructor(kind: SyncErrorKind, message: string) {
    super(message);
    this.name = 'SyncError';
    this.kind = kind;
  }
}

/**
 * Where a pull resumes. With an id, it is the last row already read: the next rows come strictly
 * after (server_updated_at, id), so rows that share a timestamp are never skipped at a page edge.
 * Without one, every row changed after `at` is read.
 */
export interface PullCursor {
  at: string;
  id: string | null;
}

export interface RemoteStore {
  /** Upserts rows and returns the rows as stored on the server. */
  upsert(table: SyncTableName, rows: Row[]): Promise<Row[]>;
  /** Rows after the cursor (exclusive), oldest first by server_updated_at then id. */
  pull(table: SyncTableName, ownerColumn: 'user_id' | 'id', userId: string, after: PullCursor | null, limit: number): Promise<Row[]>;
}

export type SyncStatus = 'idle' | 'synced' | 'offline' | 'auth_required' | 'error';

export interface SyncReport {
  status: SyncStatus;
  pushed: number;
  pulled: number;
  rejected: number;
  changedTables: SyncTableName[];
}

export const SYNC_CONFIG = {
  pushBatchSize: 100,
  pullPageSize: 500,
  pullOverlapMs: 60_000,
  maxAttempts: 3,
  maxBatchesPerRun: 200,
} as const;

interface OutboxRow extends StoredRow {
  row_id: string;
  queued_at: string;
  attempts: number;
  exists_locally: number;
}

export interface SyncEngineOptions {
  db: SqlDatabase;
  remote: RemoteStore;
  userId: string;
  onTablesChanged?: (tables: SyncTableName[]) => void;
  config?: Partial<Record<keyof typeof SYNC_CONFIG, number>>;
}

export function createSyncEngine({ db, remote, userId, onTablesChanged, config: overrides }: SyncEngineOptions) {
  const limits = { ...SYNC_CONFIG, ...overrides };
  let running: Promise<SyncReport> | null = null;
  let again = false;

  async function applyRemoteRow(table: SyncTableName, row: Row): Promise<boolean> {
    const def = SYNC_TABLES[table];
    const parsed = def.fromServer(row);
    if (!parsed) return false;
    const { entity, deletedAt } = parsed as { entity: SyncEntity; deletedAt: string | null };
    return db.transaction(async (tx) => {
      const local = await tx.get<{ updated_at: string; user_id: string; pending: number | null }>(
        `SELECT t.updated_at, t.user_id, o.rejected AS pending
         FROM ${table} t LEFT JOIN outbox o ON o.table_name = ? AND o.row_id = t.id
         WHERE t.id = ?`,
        [table, entity.id],
      );
      if (local && local.user_id !== userId) return false;
      const localMs = local ? Date.parse(local.updated_at) : Number.NEGATIVE_INFINITY;
      const remoteMs = Date.parse(entity.updatedAt);
      const hasPendingChange = local?.pending === 0;

      if (local && localMs > remoteMs) {
        // The local version is newer; if it is queued it will be pushed. Otherwise keep it as is
        // (re-queueing here could loop forever against a server that clamps future timestamps).
        return false;
      }
      if (local && localMs === remoteMs && !hasPendingChange) return false; // already up to date
      await writeRecord(tx, def, userId, entity, { deletedAt, enqueue: false });
      // A pending local change older than the server's version lost the conflict.
      await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [table, entity.id]);
      return true;
    });
  }

  async function markFailure(table: SyncTableName, rowId: string, attempts: number, message: string) {
    const nextAttempts = attempts + 1;
    await db.run('UPDATE outbox SET attempts = ?, last_error = ?, rejected = ? WHERE table_name = ? AND row_id = ?', [
      nextAttempts,
      message.slice(0, 500),
      nextAttempts >= limits.maxAttempts ? 1 : 0,
      table,
      rowId,
    ]);
  }

  async function pushBatch(table: SyncTableName, batch: OutboxRow[]): Promise<{ pushed: number; changed: boolean }> {
    const def = SYNC_TABLES[table];
    const rows = batch.map((item) => {
      const entity = parseDoc<SyncEntity>(item)!;
      const deletedAt = def.softDelete ? item.deleted_at : null;
      return def.toServer(entity, userId, deletedAt) as Row;
    });
    const stored = await remote.upsert(table, rows);

    const storedById = new Map<string, { entity: SyncEntity; deletedAt: string | null }>();
    for (const row of stored) {
      const parsed = def.fromServer(row) as { entity: SyncEntity; deletedAt: string | null } | null;
      if (parsed) storedById.set(parsed.entity.id, parsed);
    }

    let changed = false;
    await db.transaction(async (tx) => {
      for (const item of batch) {
        const current = await tx.get<{ updated_at: string }>(`SELECT updated_at FROM ${table} WHERE id = ?`, [item.row_id]);
        // Edited again while we were pushing: keep it queued for the next round.
        if (current && current.updated_at !== item.updated_at) continue;
        await tx.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [table, item.row_id]);
        // The server is the authority for what it stored: it may have kept a newer version from
        // another device, or clamped a clock that runs ahead. Adopt its version.
        const winner = storedById.get(item.row_id);
        if (winner && Date.parse(winner.entity.updatedAt) !== Date.parse(item.updated_at)) {
          await writeRecord(tx, def, userId, winner.entity, { deletedAt: winner.deletedAt, enqueue: false });
          changed = true;
        }
      }
    });
    return { pushed: batch.length, changed };
  }

  async function pushTable(table: SyncTableName, report: SyncReport): Promise<void> {
    // The queue is read in order from a cursor, so each change is tried at most once per run: a
    // record the server rejects waits for the next run instead of using up its attempts at once.
    // A record edited while it was being pushed is queued again with a later time, so it is
    // normally still sent in this run.
    let after: { queuedAt: string; rowId: string } | null = null;
    for (let i = 0; i < limits.maxBatchesPerRun; i++) {
      const batch: OutboxRow[] = await db.all<OutboxRow>(
        `SELECT o.row_id, o.queued_at, o.attempts, t.id, t.doc, t.updated_at, t.deleted_at,
                CASE WHEN t.id IS NULL THEN 0 ELSE 1 END AS exists_locally
         FROM outbox o LEFT JOIN ${table} t ON t.id = o.row_id AND t.user_id = ?
         WHERE o.table_name = ? AND o.rejected = 0
           AND (? IS NULL OR o.queued_at > ? OR (o.queued_at = ? AND o.row_id > ?))
         ORDER BY o.queued_at, o.row_id
         LIMIT ?`,
        [
          userId,
          table,
          after?.queuedAt ?? null,
          after?.queuedAt ?? null,
          after?.queuedAt ?? null,
          after?.rowId ?? null,
          limits.pushBatchSize,
        ],
      );
      const last = batch[batch.length - 1];
      if (!last) return;
      after = { queuedAt: last.queued_at, rowId: last.row_id };

      const orphans = batch.filter((b) => b.exists_locally === 0 || parseDoc(b) === null);
      for (const orphan of orphans) {
        await db.run('DELETE FROM outbox WHERE table_name = ? AND row_id = ?', [table, orphan.row_id]);
      }
      const valid = batch.filter((b) => !orphans.includes(b));
      if (valid.length === 0) continue;

      const record = (result: { pushed: number; changed: boolean }) => {
        report.pushed += result.pushed;
        if (result.changed && !report.changedTables.includes(table)) report.changedTables.push(table);
      };
      try {
        record(await pushBatch(table, valid));
      } catch (error) {
        if (!(error instanceof SyncError) || error.kind !== 'rejected') throw error;
        // Find the offending record(s) by pushing one at a time.
        for (const item of valid) {
          try {
            record(await pushBatch(table, [item]));
          } catch (inner) {
            if (!(inner instanceof SyncError) || inner.kind !== 'rejected') throw inner;
            await markFailure(table, item.row_id, item.attempts, inner.message);
            report.rejected += 1;
          }
        }
      }
    }
  }

  async function pullTable(table: SyncTableName, report: SyncReport): Promise<void> {
    const def = SYNC_TABLES[table];
    const saved = await db.get<{ cursor: string }>('SELECT cursor FROM sync_cursors WHERE table_name = ?', [table]);
    // Each run starts a little before the saved cursor, so a row that committed late with an
    // older server timestamp is still received; applying a row twice is harmless.
    let after: PullCursor | null = null;
    if (saved) {
      const ms = Date.parse(saved.cursor);
      after = Number.isFinite(ms) ? { at: new Date(ms - limits.pullOverlapMs).toISOString(), id: null } : null;
    }
    let newest: string | null = saved?.cursor ?? null;

    for (let page = 0; page < limits.maxBatchesPerRun; page++) {
      const rows = await remote.pull(table, def.ownerColumn, userId, after, limits.pullPageSize);
      for (const row of rows) {
        if (await applyRemoteRow(table, row)) {
          report.pulled += 1;
          if (!report.changedTables.includes(table)) report.changedTables.push(table);
        }
      }
      // Rows come oldest first, so the last one is the newest.
      const last = rows[rows.length - 1];
      const lastAt = last && typeof last.server_updated_at === 'string' && Number.isFinite(Date.parse(last.server_updated_at)) ? last.server_updated_at : null;
      if (lastAt && (!newest || Date.parse(lastAt) >= Date.parse(newest))) newest = lastAt;
      if (rows.length < limits.pullPageSize) break;
      // A page whose last row has no usable position can't be paged past; the next run retries.
      if (!lastAt || last?.id === undefined || last.id === null) break;
      after = { at: lastAt, id: String(last.id) };
    }
    if (newest && newest !== saved?.cursor) {
      await db.run(
        'INSERT INTO sync_cursors (table_name, cursor) VALUES (?, ?) ON CONFLICT (table_name) DO UPDATE SET cursor = excluded.cursor',
        [table, newest],
      );
    }
  }

  async function runOnce(): Promise<SyncReport> {
    const report: SyncReport = { status: 'synced', pushed: 0, pulled: 0, rejected: 0, changedTables: [] };
    try {
      for (const table of SYNC_TABLE_NAMES) await pushTable(table, report);
      for (const table of SYNC_TABLE_NAMES) await pullTable(table, report);
    } catch (error) {
      report.status =
        error instanceof SyncError
          ? error.kind === 'auth'
            ? 'auth_required'
            : error.kind === 'network'
              ? 'offline'
              : 'error'
          : 'error';
    } finally {
      if (report.changedTables.length > 0) onTablesChanged?.(report.changedTables);
    }
    return report;
  }

  return {
    /** Pushes local changes, then pulls remote ones. Concurrent calls share one run. */
    sync(): Promise<SyncReport> {
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        let report = await runOnce();
        while (again && report.status === 'synced') {
          again = false;
          const next = await runOnce();
          report = {
            ...next,
            pushed: report.pushed + next.pushed,
            pulled: report.pulled + next.pulled,
            rejected: report.rejected + next.rejected,
            changedTables: [...new Set([...report.changedTables, ...next.changedTables])],
          };
        }
        again = false;
        return report;
      })().finally(() => {
        running = null;
      });
      return running;
    },

    async pendingCount(): Promise<number> {
      const row = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM outbox WHERE rejected = 0');
      return row?.n ?? 0;
    },

    async rejectedChanges(): Promise<{ table: SyncTableName; rowId: string; error: string | null }[]> {
      const rows = await db.all<{ table_name: SyncTableName; row_id: string; last_error: string | null }>(
        'SELECT table_name, row_id, last_error FROM outbox WHERE rejected = 1 ORDER BY queued_at',
      );
      return rows.map((r) => ({ table: r.table_name, rowId: r.row_id, error: r.last_error }));
    },

    /** Gives parked changes another chance (for example after an app update fixed validation). */
    async retryRejected(): Promise<void> {
      await db.run('UPDATE outbox SET rejected = 0, attempts = 0 WHERE rejected = 1');
    },

    /** Drops parked changes; the server's version (if any) is restored by a full pull. */
    async discardRejected(): Promise<void> {
      await db.transaction(async (tx) => {
        const parked = await tx.all<{ table_name: SyncTableName; row_id: string }>(
          'SELECT table_name, row_id FROM outbox WHERE rejected = 1',
        );
        for (const item of parked) {
          if (!SYNC_TABLE_NAMES.includes(item.table_name)) continue;
          await tx.run(`DELETE FROM ${item.table_name} WHERE id = ? AND user_id = ?`, [item.row_id, userId]);
        }
        await tx.run('DELETE FROM outbox WHERE rejected = 1');
        await tx.run('DELETE FROM sync_cursors');
      });
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
