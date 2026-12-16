/**
 * @jest-environment node
 */
import { createNutritionRepository } from '@/features/nutrition/repository';
import { createMeasurementsRepository } from '@/features/progress/repository';
import { createRepoContext } from '@/services/data/context';
import { exportFileName, exportLocalData } from '@/services/data/local-export';
import { SYNC_TABLE_NAMES } from '@/services/sync/tables';
import type { DayKey } from '@/utils/dates';

import { createTestContext, sequentialIds } from '../../helpers/db';
import { foodSnapshot } from '../../helpers/factories';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const DAY = '2026-12-16' as DayKey;

describe('exportLocalData', () => {
  it('exports every table, even when empty, in a versioned envelope', async () => {
    const { db } = await createTestContext(USER);
    const now = new Date('2026-12-16T10:00:00.000Z');
    const result = (await exportLocalData(db, USER, now)) as { format: string; version: number; source: string; exportedAt: string; data: Record<string, unknown[]> };
    expect(result).toMatchObject({ format: 'form-export', version: 1, source: 'device', exportedAt: '2026-12-16T10:00:00.000Z' });
    expect(Object.keys(result.data).sort()).toEqual([...SYNC_TABLE_NAMES].sort());
    for (const rows of Object.values(result.data)) expect(rows).toEqual([]);
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('includes the person’s records, leaves out deleted ones and never includes another person’s', async () => {
    const { db, ctx } = await createTestContext(USER);
    const nutrition = createNutritionRepository(ctx);
    const kept = await nutrition.diary.add({ dayKey: DAY, mealKey: 'lunch', food: foodSnapshot(), quantity: 1 });
    const removed = await nutrition.diary.add({ dayKey: DAY, mealKey: 'dinner', food: foodSnapshot(), quantity: 1 });
    await nutrition.diary.remove(removed.id);
    await nutrition.water.add(DAY, 500);
    await createMeasurementsRepository(ctx).save({ dayKey: DAY, weightKg: 80, bodyFatPct: null, waistCm: null, notes: null });

    // Another account's rows in the same file must never leak into this export.
    const otherCtx = createRepoContext(db, OTHER, { now: ctx.now, createId: sequentialIds() });
    await createNutritionRepository(otherCtx).diary.add({ dayKey: DAY, mealKey: 'lunch', food: foodSnapshot(), quantity: 3 });

    const { data } = (await exportLocalData(db, USER)) as { data: Record<string, { id: string }[]> };
    expect(data.diary_entries!.map((e) => e.id)).toEqual([kept.id]);
    expect(data.water_logs).toHaveLength(1);
    expect(data.body_measurements).toHaveLength(1);
    const text = JSON.stringify(data);
    expect(text).not.toContain(removed.id);
    expect(text).not.toContain(OTHER);
  });
});

describe('exportFileName', () => {
  it('uses the local date with zero padding', () => {
    expect(exportFileName(new Date(2026, 0, 5, 23, 59))).toBe('form-export-2026-01-05.json');
    expect(exportFileName(new Date(2026, 11, 16, 0, 0))).toBe('form-export-2026-12-16.json');
  });

  it('only contains characters that are safe in a file name', () => {
    expect(exportFileName(new Date(9999, 11, 31))).toMatch(/^form-export-\d{4}-\d{2}-\d{2}\.json$/);
  });
});
