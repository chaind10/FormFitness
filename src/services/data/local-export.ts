import type { SqlExecutor } from '@/services/database/types';
import { listRecords } from '@/services/sync/local-store';
import { SYNC_TABLE_NAMES, SYNC_TABLES } from '@/services/sync/tables';

/** Everything this device holds for the person, for device-only mode (accounts export from the server). */
export async function exportLocalData(db: SqlExecutor, userId: string, now: Date = new Date()): Promise<Record<string, unknown>> {
  const data: Record<string, unknown[]> = {};
  for (const name of SYNC_TABLE_NAMES) data[name] = await listRecords(db, SYNC_TABLES[name], userId);
  return { format: 'form-export', version: 1, source: 'device', exportedAt: now.toISOString(), data };
}

/** "form-export-2026-12-16.json" */
export function exportFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `form-export-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
