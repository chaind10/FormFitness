import type { Row } from '@/services/sync/coerce';
import { type RemoteStore, SyncError, type SyncErrorKind } from '@/services/sync/engine';
import type { SyncTableName } from '@/services/sync/tables';

/**
 * An in-memory stand-in for the Supabase tables that applies the same rules as the database
 * triggers: owner checks, last-write-wins on updated_at, clamping clocks that run ahead, and a
 * strictly increasing server_updated_at.
 */
export class FakeServer {
  readonly tables = new Map<SyncTableName, Map<string, Row>>();
  private tick = Date.parse('2026-12-16T08:00:00.000Z') * 1000; // microseconds
  serverNow = () => Date.parse('2026-12-16T12:00:00.000Z');
  failure: { kind: SyncErrorKind; times: number } | null = null;
  rejectWhen: ((table: SyncTableName, row: Row) => boolean) | null = null;
  upsertCalls: { table: SyncTableName; ids: string[] }[] = [];

  private nextServerTimestamp(): string {
    this.tick += 1;
    const ms = Math.floor(this.tick / 1000);
    const micros = String(this.tick % 1_000_000).padStart(6, '0');
    return `${new Date(ms).toISOString().slice(0, 19)}.${micros}+00:00`;
  }

  private table(name: SyncTableName): Map<string, Row> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  private maybeFail(): void {
    if (this.failure && this.failure.times > 0) {
      this.failure.times -= 1;
      throw new SyncError(this.failure.kind, `simulated ${this.failure.kind} failure`);
    }
  }

  /** Inserts a row as if another client wrote it at a given server time. */
  injectRow(table: SyncTableName, row: Row, serverUpdatedAt?: string): void {
    this.table(table).set(String(row.id), { ...row, server_updated_at: serverUpdatedAt ?? this.nextServerTimestamp() });
  }

  remoteFor(userId: string): RemoteStore {
    return {
      upsert: async (table, rows) => {
        this.maybeFail();
        this.upsertCalls.push({ table, ids: rows.map((r) => String(r.id)) });
        if (this.rejectWhen && rows.some((r) => this.rejectWhen!(table, r))) {
          throw new SyncError('rejected', '23514 new row violates check constraint');
        }
        const owner = table === 'profiles' ? 'id' : 'user_id';
        const stored: Row[] = [];
        for (const incoming of rows) {
          if (incoming[owner] !== userId) throw new SyncError('rejected', '42501 row-level security');
          const t = this.table(table);
          const existing = t.get(String(incoming.id));
          if (existing && existing[owner] !== userId) throw new SyncError('rejected', '42501 row-level security');
          let updatedAt = String(incoming.updated_at);
          if (Date.parse(updatedAt) > this.serverNow() + 5 * 60_000) updatedAt = new Date(this.serverNow()).toISOString();
          if (existing && Date.parse(updatedAt) < Date.parse(String(existing.updated_at))) {
            stored.push(existing);
            continue;
          }
          const row: Row = { ...incoming, updated_at: updatedAt, server_updated_at: this.nextServerTimestamp() };
          t.set(String(row.id), row);
          stored.push(row);
        }
        return stored;
      },
      pull: async (table, ownerColumn, uid, after, limit) => {
        this.maybeFail();
        return [...this.table(table).values()]
          .filter((r) => r[ownerColumn] === uid)
          .filter((r) => {
            if (after === null) return true;
            const at = micros(String(r.server_updated_at));
            const cursor = micros(after.at);
            return at > cursor || (after.id !== null && at === cursor && String(r.id) > after.id);
          })
          .sort((a, b) => micros(String(a.server_updated_at)) - micros(String(b.server_updated_at)) || compareIds(String(a.id), String(b.id)))
          .slice(0, limit);
      },
    };
  }
}

/** Microseconds since the epoch for an ISO timestamp with up to 6 fractional digits. */
export function micros(ts: string): number {
  const fraction = /\.(\d+)/.exec(ts)?.[1] ?? '';
  const extra = Number((fraction + '000000').slice(3, 6));
  return Date.parse(ts) * 1000 + extra;
}

/** Plain code-point order, the same order used by the cursor's `id >` comparison. */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
