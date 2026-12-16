import type { SupabaseClient } from '@supabase/supabase-js';

import type { Row } from '@/services/sync/coerce';
import { type PullCursor, type RemoteStore, SyncError, type SyncErrorKind } from '@/services/sync/engine';
import type { SyncTableName } from '@/services/sync/tables';

/** A Postgres timestamptz as PostgREST returns it (or as toISOString writes it). */
const CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;
/** Row ids are UUIDs, or slugs for custom exercises: never quotes, commas or parentheses. */
const CURSOR_ID = /^[A-Za-z0-9_:-]{1,100}$/;

/**
 * The PostgREST filter for rows strictly after the cursor. Both values are checked against strict
 * patterns before they are placed in the filter, so a malformed row can't change its meaning.
 */
export function cursorFilter(after: PullCursor): { gt: string } | { or: string } {
  if (!CURSOR_TIMESTAMP.test(after.at)) throw new SyncError('server', `Unusable sync cursor time: ${after.at.slice(0, 40)}`);
  if (after.id === null) return { gt: after.at };
  if (!CURSOR_ID.test(after.id)) throw new SyncError('server', 'Unusable sync cursor id');
  return { or: `server_updated_at.gt."${after.at}",and(server_updated_at.eq."${after.at}",id.gt."${after.id}")` };
}

interface PostgrestLikeError {
  message?: string;
  code?: string;
}

/** Maps an HTTP status / Postgres error to how the sync engine should react. */
export function classifyError(status: number, error: PostgrestLikeError | null): SyncErrorKind {
  const code = error?.code ?? '';
  if (status === 0) return 'network';
  if (status === 401 || code === 'PGRST301' || code === 'PGRST302' || code === 'PGRST303') return 'auth';
  if (status === 408 || status === 429) return 'network';
  if (status >= 500) return 'server';
  if (status >= 400) return 'rejected';
  return 'server';
}

export function createSupabaseRemote(client: SupabaseClient): RemoteStore {
  return {
    async upsert(table: SyncTableName, rows: Row[]): Promise<Row[]> {
      if (rows.length === 0) return [];
      const { data, error, status } = await client.from(table).upsert(rows, { onConflict: 'id' }).select('*');
      if (error) throw new SyncError(classifyError(status, error), `${table}: ${error.code ?? ''} ${error.message ?? ''}`.trim());
      return (data ?? []) as Row[];
    },

    async pull(table, ownerColumn, userId, after, limit): Promise<Row[]> {
      let query = client
        .from(table)
        .select('*')
        .eq(ownerColumn, userId)
        .order('server_updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit);
      if (after) {
        const filter = cursorFilter(after);
        query = 'gt' in filter ? query.gt('server_updated_at', filter.gt) : query.or(filter.or);
      }
      const { data, error, status } = await query;
      if (error) throw new SyncError(classifyError(status, error), `${table}: ${error.code ?? ''} ${error.message ?? ''}`.trim());
      return (data ?? []) as Row[];
    },
  };
}
