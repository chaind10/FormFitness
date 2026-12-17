import { RoutineDraftSchema } from '@/features/workouts/schemas';
import type { Routine, WorkoutSession } from '@/features/workouts/types';
import { NotFoundError, type RepoContext, validate, ValidationError } from '@/services/data/context';
import { listRecords, nextUpdatedAt, readRecord, softDeleteRecord, writeRecord } from '@/services/sync/local-store';
import { routinesTable, sessionsTable } from '@/services/sync/tables';
import { cloneJson } from '@/utils/ids';

export type RoutineDraft = Pick<Routine, 'name' | 'notes' | 'scheduledWeekdays' | 'exercises'>;

const ACTIVE_SESSION_KEY = 'active_session';
/** Rest timer and screen state that belong with the workout in progress. */
const ACTIVE_EXTRAS_KEY = 'active_session_extras';

export function createWorkoutsRepository(ctx: RepoContext) {
  async function saveRoutineRecord(draft: RoutineDraft, existing: Routine | null, position: number): Promise<Routine> {
    const valid = validate(RoutineDraftSchema, draft);
    const nowIso = ctx.now().toISOString();
    return {
      id: existing?.id ?? ctx.createId(),
      name: valid.name,
      notes: valid.notes?.trim() ? valid.notes.trim() : null,
      scheduledWeekdays: [...new Set(draft.scheduledWeekdays)].sort((a, b) => a - b),
      position,
      archivedAt: existing?.archivedAt ?? null,
      // Deep copy so later edits to the draft never leak into the saved template.
      exercises: cloneJson(draft.exercises),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nextUpdatedAt(existing?.updatedAt, ctx.now()),
    };
  }

  return {
    // ── Routines (templates) ──────────────────────────────────────────────────
    listRoutines(options: { includeArchived?: boolean } = {}): Promise<Routine[]> {
      return listRecords(ctx.db, routinesTable, ctx.userId, {
        where: options.includeArchived ? undefined : 'archived_at IS NULL',
        orderBy: 'position ASC, updated_at DESC',
      });
    },

    getRoutine(id: string): Promise<Routine | null> {
      return readRecord(ctx.db, routinesTable, ctx.userId, id);
    },

    async saveRoutine(draft: RoutineDraft, id?: string): Promise<Routine> {
      return ctx.db.transaction(async (tx) => {
        const existing = id ? await readRecord(tx, routinesTable, ctx.userId, id) : null;
        if (id && !existing) throw new NotFoundError('That routine');
        let position = existing?.position;
        if (position === undefined) {
          const last = await tx.get<{ p: number | null }>(
            'SELECT MAX(position) AS p FROM routines WHERE user_id = ? AND deleted_at IS NULL',
            [ctx.userId],
          );
          position = Math.min(10_000, (last?.p ?? -1) + 1);
        }
        const record = await saveRoutineRecord(draft, existing, position);
        await writeRecord(tx, routinesTable, ctx.userId, record);
        return record;
      });
    },

    async duplicateRoutine(id: string): Promise<Routine> {
      const source = await readRecord(ctx.db, routinesTable, ctx.userId, id);
      if (!source) throw new NotFoundError('That routine');
      const name = `${source.name} (copy)`.slice(0, 80);
      return this.saveRoutine({
        name,
        notes: source.notes,
        scheduledWeekdays: [],
        exercises: source.exercises.map((e) => ({ ...cloneJson(e), id: ctx.createId() })),
      });
    },

    async setRoutineArchived(id: string, archived: boolean): Promise<Routine> {
      return ctx.db.transaction(async (tx) => {
        const existing = await readRecord(tx, routinesTable, ctx.userId, id);
        if (!existing) throw new NotFoundError('That routine');
        const record: Routine = {
          ...existing,
          archivedAt: archived ? ctx.now().toISOString() : null,
          updatedAt: nextUpdatedAt(existing.updatedAt, ctx.now()),
        };
        await writeRecord(tx, routinesTable, ctx.userId, record);
        return record;
      });
    },

    async reorderRoutines(orderedIds: readonly string[]): Promise<void> {
      await ctx.db.transaction(async (tx) => {
        for (const [index, id] of orderedIds.entries()) {
          const existing = await readRecord(tx, routinesTable, ctx.userId, id);
          if (!existing || existing.position === index) continue;
          await writeRecord(tx, routinesTable, ctx.userId, {
            ...existing,
            position: index,
            updatedAt: nextUpdatedAt(existing.updatedAt, ctx.now()),
          });
        }
      });
    },

    /**
     * Puts a weekly plan in place in one step. Each day reuses the routine of the same name if
     * there is one (keeping the person's edits) or is created from its draft, and is scheduled on
     * its days; every other routine comes off the schedule. Nothing is deleted.
     */
    async applySchedule(days: readonly RoutineDraft[]): Promise<Routine[]> {
      // Validate every day before anything is written.
      for (const day of days) validate(RoutineDraftSchema, day);
      return ctx.db.transaction(async (tx) => {
        const existing = await listRecords(tx, routinesTable, ctx.userId, { where: 'archived_at IS NULL', orderBy: 'position ASC, updated_at DESC' });
        const byName = new Map<string, Routine>();
        for (const r of existing) {
          const key = r.name.trim().toLowerCase();
          if (!byName.has(key)) byName.set(key, r);
        }
        const last = await tx.get<{ p: number | null }>('SELECT MAX(position) AS p FROM routines WHERE user_id = ? AND deleted_at IS NULL', [ctx.userId]);
        let position = last?.p ?? -1;
        const used = new Set<string>();
        const result: Routine[] = [];
        for (const day of days) {
          const weekdays = [...new Set(day.scheduledWeekdays)].sort((a, b) => a - b);
          const match = byName.get(day.name.trim().toLowerCase());
          let record: Routine;
          if (match && !used.has(match.id)) {
            record = { ...match, scheduledWeekdays: weekdays, updatedAt: nextUpdatedAt(match.updatedAt, ctx.now()) };
          } else {
            position = Math.min(10_000, position + 1);
            record = await saveRoutineRecord({ ...day, scheduledWeekdays: weekdays }, null, position);
          }
          used.add(record.id);
          await writeRecord(tx, routinesTable, ctx.userId, record);
          result.push(record);
        }
        for (const r of existing) {
          if (used.has(r.id) || r.scheduledWeekdays.length === 0) continue;
          await writeRecord(tx, routinesTable, ctx.userId, { ...r, scheduledWeekdays: [], updatedAt: nextUpdatedAt(r.updatedAt, ctx.now()) });
        }
        return result;
      });
    },

    /** Deleting a routine never affects workouts already performed from it. */
    removeRoutine(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, routinesTable, ctx.userId, id, ctx.now()));
    },

    // ── Completed sessions (history) ──────────────────────────────────────────
    listSessions(range: { from?: string; to?: string; limit?: number } = {}): Promise<WorkoutSession[]> {
      const where = ["status = 'completed'"];
      const params: string[] = [];
      if (range.from) {
        where.push('started_at >= ?');
        params.push(range.from);
      }
      if (range.to) {
        where.push('started_at < ?');
        params.push(range.to);
      }
      return listRecords(ctx.db, sessionsTable, ctx.userId, {
        where: where.join(' AND '),
        params,
        orderBy: 'started_at DESC',
        limit: range.limit,
      });
    },

    /** Completed workouts that include an exercise, newest first. */
    sessionsWithExercise(exerciseId: string, limit = 100): Promise<WorkoutSession[]> {
      return listRecords(ctx.db, sessionsTable, ctx.userId, {
        where: "status = 'completed' AND EXISTS (SELECT 1 FROM json_each(doc, '$.exercises') AS e WHERE json_extract(e.value, '$.exerciseId') = ?)",
        params: [exerciseId],
        orderBy: 'started_at DESC',
        limit: Math.min(500, Math.max(1, Math.floor(limit))),
      });
    },

    /** Completed workouts started before a time that include any of the exercises (for records). */
    sessionsBefore(beforeIso: string, exerciseIds: readonly string[]): Promise<WorkoutSession[]> {
      const ids = [...new Set(exerciseIds)].slice(0, 100);
      if (ids.length === 0) return Promise.resolve([]);
      const marks = ids.map(() => '?').join(', ');
      return listRecords(ctx.db, sessionsTable, ctx.userId, {
        where: `status = 'completed' AND started_at < ? AND EXISTS (SELECT 1 FROM json_each(doc, '$.exercises') AS e WHERE json_extract(e.value, '$.exerciseId') IN (${marks}))`,
        params: [beforeIso, ...ids],
        orderBy: 'started_at ASC',
      });
    },

    getSession(id: string): Promise<WorkoutSession | null> {
      return readRecord(ctx.db, sessionsTable, ctx.userId, id);
    },

    async saveCompletedSession(session: WorkoutSession): Promise<WorkoutSession> {
      if (session.status !== 'completed' || !session.endedAt) {
        throw new ValidationError('Only finished workouts can be saved to history.');
      }
      return ctx.db.transaction(async (tx) => {
        const existing = await readRecord(tx, sessionsTable, ctx.userId, session.id, { includeDeleted: true });
        const record: WorkoutSession = {
          ...cloneJson(session),
          updatedAt: nextUpdatedAt(existing?.updatedAt ?? session.updatedAt, ctx.now()),
        };
        await writeRecord(tx, sessionsTable, ctx.userId, record);
        await tx.run('DELETE FROM kv WHERE key IN (?, ?)', [ACTIVE_SESSION_KEY, ACTIVE_EXTRAS_KEY]);
        return record;
      });
    },

    async updateSessionDetails(id: string, patch: { name?: string; notes?: string | null; rating?: number | null }): Promise<WorkoutSession> {
      if (patch.name !== undefined && (patch.name.trim().length === 0 || patch.name.trim().length > 80)) {
        throw new ValidationError('Use a name between 1 and 80 characters.');
      }
      if (patch.notes && patch.notes.length > 2000) throw new ValidationError('Notes must be 2,000 characters or fewer.');
      if (patch.rating !== undefined && patch.rating !== null && (!Number.isInteger(patch.rating) || patch.rating < 1 || patch.rating > 5)) {
        throw new ValidationError('Choose a rating from 1 to 5.');
      }
      return ctx.db.transaction(async (tx) => {
        const existing = await readRecord(tx, sessionsTable, ctx.userId, id);
        if (!existing) throw new NotFoundError('That workout');
        const record: WorkoutSession = {
          ...existing,
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes?.trim() || null } : {}),
          ...(patch.rating !== undefined ? { rating: patch.rating } : {}),
          updatedAt: nextUpdatedAt(existing.updatedAt, ctx.now()),
        };
        await writeRecord(tx, sessionsTable, ctx.userId, record);
        return record;
      });
    },

    removeSession(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, sessionsTable, ctx.userId, id, ctx.now()));
    },

    // ── The workout in progress (device only, survives restarts and crashes) ──
    async loadActiveSession(): Promise<WorkoutSession | null> {
      const row = await ctx.db.get<{ value: string }>('SELECT value FROM kv WHERE key = ?', [ACTIVE_SESSION_KEY]);
      if (!row) return null;
      try {
        const session = JSON.parse(row.value) as WorkoutSession;
        return session && session.status === 'active' && Array.isArray(session.exercises) ? session : null;
      } catch {
        return null;
      }
    },

    async saveActiveSession(session: WorkoutSession | null): Promise<void> {
      if (!session) {
        await ctx.db.run('DELETE FROM kv WHERE key IN (?, ?)', [ACTIVE_SESSION_KEY, ACTIVE_EXTRAS_KEY]);
        return;
      }
      await ctx.db.run(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        [ACTIVE_SESSION_KEY, JSON.stringify(session)],
      );
    },

    /** Parsed JSON saved with the active workout (validated by the caller), or null. */
    async loadActiveExtras(): Promise<unknown> {
      const row = await ctx.db.get<{ value: string }>('SELECT value FROM kv WHERE key = ?', [ACTIVE_EXTRAS_KEY]);
      if (!row) return null;
      try {
        return JSON.parse(row.value) as unknown;
      } catch {
        return null;
      }
    },

    async saveActiveExtras(extras: unknown): Promise<void> {
      await ctx.db.run(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        [ACTIVE_EXTRAS_KEY, JSON.stringify(extras)],
      );
    },
  };
}

export type WorkoutsRepository = ReturnType<typeof createWorkoutsRepository>;
