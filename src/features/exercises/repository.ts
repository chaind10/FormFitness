import { EXERCISE_CATALOG, getCatalogExercise } from '@/features/exercises/catalog/exercises';
import { CustomExerciseSchema, type CustomExerciseInput } from '@/features/exercises/schemas';
import type { Exercise, ExerciseFavorite } from '@/features/exercises/types';
import { NotFoundError, type RepoContext, validate } from '@/services/data/context';
import { listRecords, nextUpdatedAt, readRecord, softDeleteRecord, writeRecord } from '@/services/sync/local-store';
import { type CustomExercise, exerciseFavoritesTable, exercisesTable } from '@/services/sync/tables';

export function createExercisesRepository(ctx: RepoContext) {
  const listCustom = () => listRecords(ctx.db, exercisesTable, ctx.userId, { orderBy: "json_extract(doc, '$.name') COLLATE NOCASE" });

  return {
    listCustom,

    /** The built-in catalog followed by the user's own exercises. */
    async all(): Promise<Exercise[]> {
      return [...EXERCISE_CATALOG, ...(await listCustom())];
    },

    /** Finds any exercise, including deleted custom ones (history must still render). */
    async get(id: string): Promise<Exercise | null> {
      return getCatalogExercise(id) ?? (await readRecord(ctx.db, exercisesTable, ctx.userId, id, { includeDeleted: true }));
    },

    /** Like get(), and says whether a custom exercise has been deleted. */
    async getDetail(id: string): Promise<{ exercise: Exercise; deleted: boolean } | null> {
      const catalog = getCatalogExercise(id);
      if (catalog) return { exercise: catalog, deleted: false };
      const live = await readRecord(ctx.db, exercisesTable, ctx.userId, id);
      if (live) return { exercise: live, deleted: false };
      const deleted = await readRecord(ctx.db, exercisesTable, ctx.userId, id, { includeDeleted: true });
      return deleted ? { exercise: deleted, deleted: true } : null;
    },

    async saveCustom(input: CustomExerciseInput, id?: string): Promise<CustomExercise> {
      const valid = validate(CustomExerciseSchema, input);
      return ctx.db.transaction(async (tx) => {
        const existing = id ? await readRecord(tx, exercisesTable, ctx.userId, id) : null;
        if (id && !existing) throw new NotFoundError('That exercise');
        const nowIso = ctx.now().toISOString();
        const record: CustomExercise = {
          id: existing?.id ?? ctx.createId(),
          name: valid.name,
          aliases: [],
          description: valid.description,
          instructions: valid.instructions,
          startPosition: '',
          endPosition: '',
          primaryMuscles: valid.primaryMuscles,
          secondaryMuscles: valid.secondaryMuscles,
          equipment: valid.equipment,
          difficulty: valid.difficulty,
          movementPattern: valid.movementPattern,
          category: valid.category,
          trackingType: valid.trackingType,
          commonMistakes: [],
          safetyNotes: [],
          media: null,
          isCustom: true,
          source: 'You',
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nextUpdatedAt(existing?.updatedAt, ctx.now()),
        };
        await writeRecord(tx, exercisesTable, ctx.userId, record);
        return record;
      });
    },

    /** Deleting keeps past workouts intact: they store a snapshot of the exercise. */
    removeCustom(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, exercisesTable, ctx.userId, id, ctx.now()));
    },

    async favoriteIds(): Promise<Set<string>> {
      const rows = await listRecords(ctx.db, exerciseFavoritesTable, ctx.userId);
      return new Set(rows.map((r) => r.exerciseId));
    },

    async setFavorite(exerciseId: string, favorite: boolean): Promise<void> {
      if (!getCatalogExercise(exerciseId) && !(await readRecord(ctx.db, exercisesTable, ctx.userId, exerciseId))) {
        throw new NotFoundError('That exercise');
      }
      await ctx.db.transaction(async (tx) => {
        const rows = await listRecords(tx, exerciseFavoritesTable, ctx.userId, { where: 'exercise_id = ?', params: [exerciseId] });
        if (favorite && rows.length === 0) {
          const nowIso = ctx.now().toISOString();
          const record: ExerciseFavorite = { id: ctx.createId(), exerciseId, createdAt: nowIso, updatedAt: nowIso };
          await writeRecord(tx, exerciseFavoritesTable, ctx.userId, record);
        }
        if (!favorite) {
          // Remove every copy (two offline devices may each have favourited it).
          for (const row of rows) await softDeleteRecord(tx, exerciseFavoritesTable, ctx.userId, row.id, ctx.now());
        }
      });
    },
  };
}

export type ExercisesRepository = ReturnType<typeof createExercisesRepository>;
