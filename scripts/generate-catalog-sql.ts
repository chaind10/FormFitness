/**
 * Writes a migration that upserts the built-in exercise catalog.
 *
 *   npm run gen:catalog-sql            # new migration named with the current UTC time
 *   npm run gen:catalog-sql -- <file>  # overwrite a specific (not yet deployed) migration
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { EXERCISE_CATALOG } from '../src/features/exercises/catalog/exercises.ts';
import { catalogToSql } from './lib/catalog-sql.ts';

const migrationsDir = join(import.meta.dirname, '..', 'supabase', 'migrations');

function timestamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(
    date.getUTCMinutes(),
  )}${p(date.getUTCSeconds())}`;
}

const target = process.argv[2] ?? join(migrationsDir, `${timestamp(new Date())}_exercise_catalog.sql`);
writeFileSync(target, catalogToSql(EXERCISE_CATALOG));
const count = readdirSync(migrationsDir).filter((f) => f.endsWith('_exercise_catalog.sql')).length;
console.log(`Wrote ${EXERCISE_CATALOG.length} exercises to ${target} (${count} catalog migration(s) in total).`);
