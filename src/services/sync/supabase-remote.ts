import type { SupabaseClient } from '@supabase/supabase-js';

import type { Row } from '@/services/sync/coerce';
import { type RemoteStore, SyncError, type SyncErrorKind } from '@/services/sync/engine';
import type { SyncTableName } from '@/services/sync/tables';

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
      if (after) query = query.gt('server_updated_at', after);
      const { data, error, status } = await query;
      if (error) throw new SyncError(classifyError(status, error), `${table}: ${error.code ?? ''} ${error.message ?? ''}`.trim());
      return (data ?? []) as Row[];
    },
  };
}
