import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { EXERCISE_CATALOG } from '@/features/exercises/catalog/exercises';

import { catalogToSql, idsInCatalogSql, sqlString, sqlTextArray } from '../../../scripts/lib/catalog-sql';

const migrationsDir = join(__dirname, '..', '..', '..', 'supabase', 'migrations');
const catalogMigrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('_exercise_catalog.sql'))
  .sort();

describe('exercise catalog migration', () => {
  it('the latest catalog migration matches the app catalog (run `npm run gen:catalog-sql` after editing it)', () => {
    const latest = catalogMigrations[catalogMigrations.length - 1];
    expect(latest).toBeDefined();
    const sql = readFileSync(join(migrationsDir, latest!), 'utf8');
    expect(sql).toBe(catalogToSql(EXERCISE_CATALOG));
  });

  it('no catalog id ever shipped has been removed from the app', () => {
    const current = new Set(EXERCISE_CATALOG.map((e) => e.id));
    for (const file of catalogMigrations) {
      for (const id of idsInCatalogSql(readFileSync(join(migrationsDir, file), 'utf8'))) {
        expect(current.has(id)).toBe(true);
      }
    }
  });

  it('escapes SQL text safely', () => {
    expect(sqlString("Farmer's carry")).toBe("'Farmer''s carry'");
    expect(sqlString("'); drop table exercises; --")).toBe("'''); drop table exercises; --'");
    expect(() => sqlString('a\u0000b')).toThrow();
    expect(sqlTextArray([])).toBe("'{}'::text[]");
    expect(sqlTextArray(["it's", 'b'])).toBe("array['it''s', 'b']::text[]");
  });

  it('rejects duplicate ids and custom exercises', () => {
    const first = EXERCISE_CATALOG[0]!;
    expect(() => catalogToSql([first, first])).toThrow(/Duplicate/);
    expect(() => catalogToSql([{ ...first, isCustom: true }])).toThrow(/Custom/);
  });
});
