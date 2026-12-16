import { MeasurementInputSchema, type MeasurementInput } from '@/features/progress/schemas';
import type { BodyMeasurement } from '@/features/progress/types';
import { type RepoContext, validate } from '@/services/data/context';
import { listRecords, nextUpdatedAt, softDeleteRecord, writeRecord } from '@/services/sync/local-store';
import { measurementsTable } from '@/services/sync/tables';
import type { DayKey } from '@/utils/dates';

export function createMeasurementsRepository(ctx: RepoContext) {
  return {
    list(range: { from?: DayKey; to?: DayKey } = {}): Promise<BodyMeasurement[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (range.from) {
        where.push('measured_on >= ?');
        params.push(range.from);
      }
      if (range.to) {
        where.push('measured_on <= ?');
        params.push(range.to);
      }
      return listRecords(ctx.db, measurementsTable, ctx.userId, {
        where: where.join(' AND ') || undefined,
        params,
        orderBy: 'measured_on ASC, updated_at ASC',
      });
    },

    async latestWeight(): Promise<BodyMeasurement | null> {
      const rows = await listRecords(ctx.db, measurementsTable, ctx.userId, { orderBy: 'measured_on DESC, updated_at DESC', limit: 30 });
      return rows.find((m) => m.weightKg !== null) ?? null;
    },

    /** One record per day: saving again for the same day updates it. */
    async save(input: MeasurementInput): Promise<BodyMeasurement> {
      const valid = validate(MeasurementInputSchema, input);
      return ctx.db.transaction(async (tx) => {
        const [existing] = await listRecords(tx, measurementsTable, ctx.userId, {
          where: 'measured_on = ?',
          params: [valid.dayKey],
          orderBy: 'updated_at DESC',
          limit: 1,
        });
        const nowIso = ctx.now().toISOString();
        const record: BodyMeasurement = {
          id: existing?.id ?? ctx.createId(),
          dayKey: valid.dayKey,
          weightKg: valid.weightKg,
          bodyFatPct: valid.bodyFatPct,
          waistCm: valid.waistCm,
          notes: valid.notes?.trim() ? valid.notes.trim() : null,
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nextUpdatedAt(existing?.updatedAt, ctx.now()),
        };
        await writeRecord(tx, measurementsTable, ctx.userId, record);
        return record;
      });
    },

    remove(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, measurementsTable, ctx.userId, id, ctx.now()));
    },
  };
}

export type MeasurementsRepository = ReturnType<typeof createMeasurementsRepository>;
