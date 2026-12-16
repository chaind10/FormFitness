import { TargetsInputSchema, type TargetsInput } from '@/features/goals/schemas';
import type { StoredTargets } from '@/features/goals/types';
import { type RepoContext, validate } from '@/services/data/context';
import { listRecords, nextUpdatedAt, writeRecord } from '@/services/sync/local-store';
import { targetsTable } from '@/services/sync/tables';
import type { DayKey } from '@/utils/dates';

export function createTargetsRepository(ctx: RepoContext) {
  return {
    /** Targets in effect on a day: the latest record starting on or before it. */
    async activeOn(day: DayKey): Promise<StoredTargets | null> {
      const [row] = await listRecords(ctx.db, targetsTable, ctx.userId, {
        where: 'effective_from <= ?',
        params: [day],
        orderBy: 'effective_from DESC, updated_at DESC',
        limit: 1,
      });
      return row ?? null;
    },

    history(): Promise<StoredTargets[]> {
      return listRecords(ctx.db, targetsTable, ctx.userId, { orderBy: 'effective_from DESC, updated_at DESC' });
    },

    /** Saves approved targets. Saving twice for the same day replaces that day's record. */
    async save(input: TargetsInput): Promise<StoredTargets> {
      const valid = validate(TargetsInputSchema, input);
      return ctx.db.transaction(async (tx) => {
        const [sameDay] = await listRecords(tx, targetsTable, ctx.userId, {
          where: 'effective_from = ?',
          params: [valid.effectiveFrom],
          orderBy: 'updated_at DESC',
          limit: 1,
        });
        const nowIso = ctx.now().toISOString();
        const record: StoredTargets = {
          ...valid,
          id: sameDay?.id ?? ctx.createId(),
          approvedAt: nowIso,
          createdAt: sameDay?.createdAt ?? nowIso,
          updatedAt: nextUpdatedAt(sameDay?.updatedAt, ctx.now()),
        };
        await writeRecord(tx, targetsTable, ctx.userId, record);
        return record;
      });
    },
  };
}

export type TargetsRepository = ReturnType<typeof createTargetsRepository>;
