import type { SqlDatabase } from '@/services/database/types';
import { DataUnavailableError } from '@/utils/errors';

/**
 * On-device schema migrations, applied in order and tracked with PRAGMA user_version.
 * Never edit a released migration; append a new one.
 *
 * Every synced table stores the full record as JSON in `doc`, plus the columns needed to query it.
 */
const SYNCED = (name: string, extra: string) => `
  CREATE TABLE IF NOT EXISTS ${name} (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    doc TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT${extra ? `,\n    ${extra}` : ''}
  );`;

export const LOCAL_MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS outbox (
    table_name TEXT NOT NULL,
    row_id TEXT NOT NULL,
    queued_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    rejected INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (table_name, row_id)
  );
  CREATE TABLE IF NOT EXISTS sync_cursors (table_name TEXT PRIMARY KEY NOT NULL, cursor TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS food_cache (id TEXT PRIMARY KEY NOT NULL, doc TEXT NOT NULL, fetched_at TEXT NOT NULL);
  ${SYNCED('profiles', '')}
  ${SYNCED('nutrition_targets', 'effective_from TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS nutrition_targets_day ON nutrition_targets (user_id, effective_from);
  ${SYNCED('body_measurements', 'measured_on TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS body_measurements_day ON body_measurements (user_id, measured_on);
  ${SYNCED('exercises', '')}
  ${SYNCED('exercise_favorites', 'exercise_id TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS exercise_favorites_exercise ON exercise_favorites (user_id, exercise_id);
  ${SYNCED('routines', 'position INTEGER NOT NULL DEFAULT 0, archived_at TEXT')}
  ${SYNCED('workout_sessions', 'started_at TEXT NOT NULL, status TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS workout_sessions_started ON workout_sessions (user_id, started_at);
  ${SYNCED('custom_foods', 'name TEXT NOT NULL, barcode TEXT')}
  CREATE INDEX IF NOT EXISTS custom_foods_barcode ON custom_foods (user_id, barcode);
  ${SYNCED('food_favorites', 'food_id TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS food_favorites_food ON food_favorites (user_id, food_id);
  ${SYNCED('recipes', 'name TEXT NOT NULL')}
  ${SYNCED('diary_entries', 'day TEXT NOT NULL, meal_key TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS diary_entries_day ON diary_entries (user_id, day);
  ${SYNCED('water_logs', 'day TEXT NOT NULL')}
  CREATE INDEX IF NOT EXISTS water_logs_day ON water_logs (user_id, day);
  `,
];

export async function migrateLocalDatabase(db: SqlDatabase): Promise<number> {
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > LOCAL_MIGRATIONS.length) {
    throw new DataUnavailableError('This data was created by a newer version of FORM. Please update the app.');
  }
  for (let version = current; version < LOCAL_MIGRATIONS.length; version++) {
    await db.transaction(async (tx) => {
      for (const statement of splitStatements(LOCAL_MIGRATIONS[version]!)) {
        await tx.run(statement);
      }
      await tx.run(`PRAGMA user_version = ${version + 1}`);
    });
  }
  return LOCAL_MIGRATIONS.length;
}

/** Splits a migration into statements. Migrations never contain semicolons inside literals. */
export function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
