import { baseServing, type FoodItem, type Nutrients } from '@shared/food-model.ts';
import { normalizeBarcode } from '@shared/gtin.ts';
import { z } from 'zod';

import { computeEntry, sumNutrients, validateQuantity } from '@/features/nutrition/logic/nutrients';
import {
  CustomFoodSchema,
  customFoodToPer100,
  QuantitySchema,
  RecipeSchema,
  WaterAmountSchema,
  type CustomFoodInput,
} from '@/features/nutrition/schemas';
import type {
  CustomFoodRecord,
  DiaryEntry,
  FoodFavorite,
  FoodSnapshot,
  Recipe,
  RecipeIngredient,
  WaterLog,
} from '@/features/nutrition/types';
import { NotFoundError, type RepoContext, validate, ValidationError } from '@/services/data/context';
import { listRecords, nextUpdatedAt, readRecord, softDeleteRecord, writeRecord } from '@/services/sync/local-store';
import { customFoodsTable, diaryTable, foodFavoritesTable, recipesTable, waterTable } from '@/services/sync/tables';
import type { SqlExecutor } from '@/services/database/types';
import { isValidDayKey, type DayKey } from '@/utils/dates';
import { cloneJson } from '@/utils/ids';

export const NUTRITION_LIMITS = {
  maxEntriesPerDay: 200,
  maxWaterPerDayMl: 20_000,
  maxRecipeIngredients: 60,
  maxCachedFoods: 500,
  maxRecentFoods: 30,
} as const;

const MEAL_KEY_RE = /^[a-z0-9_]{1,40}$/;

function assertDay(day: string): asserts day is DayKey {
  if (!isValidDayKey(day)) throw new ValidationError('Invalid date.');
}

function assertMealKey(key: string): void {
  if (!MEAL_KEY_RE.test(key)) throw new ValidationError('Choose a meal.');
}

export interface DiaryEntryInput {
  dayKey: DayKey;
  mealKey: string;
  food: FoodSnapshot;
  quantity: number;
}

export interface RecipeDraft {
  name: string;
  servings: number;
  cookedWeightG: number | null;
  instructions: string | null;
  ingredients: Omit<RecipeIngredient, 'id'>[];
}

/** Presents a custom food record as a FoodItem the rest of the app can log. */
export function customFoodToItem(record: CustomFoodRecord): FoodItem {
  const item: FoodItem = {
    id: `custom:${record.id}`,
    source: 'custom',
    sourceId: record.id,
    name: record.name,
    baseUnit: record.baseUnit,
    nutrientsPer100: record.nutrientsPer100,
    servings: record.servings,
    defaultServingId: record.defaultServingId,
  };
  if (record.brand) item.brand = record.brand;
  if (record.barcode) item.barcode = record.barcode;
  return item;
}

export function createNutritionRepository(ctx: RepoContext) {
  async function countEntries(tx: SqlExecutor, day: DayKey): Promise<number> {
    const row = await tx.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM diary_entries WHERE user_id = ? AND day = ? AND deleted_at IS NULL',
      [ctx.userId, day],
    );
    return row?.n ?? 0;
  }

  async function nextPosition(tx: SqlExecutor, day: DayKey, mealKey: string): Promise<number> {
    const row = await tx.get<{ p: number | null }>(
      'SELECT MAX(position) AS p FROM diary_entries WHERE user_id = ? AND day = ? AND meal_key = ? AND deleted_at IS NULL',
      [ctx.userId, day, mealKey],
    );
    return Math.min(10_000, (row?.p ?? -1) + 1);
  }

  function buildEntry(input: DiaryEntryInput, id: string, position: number, createdAt: string, previousUpdatedAt?: string): DiaryEntry {
    assertDay(input.dayKey);
    assertMealKey(input.mealKey);
    const quantity = Math.round(validate(QuantitySchema, input.quantity) * 1000) / 1000;
    const problem = validateQuantity(quantity, input.food.servingAmount);
    if (problem) throw new ValidationError(problem);
    const { amount, nutrients } = computeEntry(input.food, quantity);
    return {
      id,
      dayKey: input.dayKey,
      mealKey: input.mealKey,
      food: cloneJson(input.food),
      quantity,
      amount,
      nutrients,
      position,
      createdAt,
      updatedAt: nextUpdatedAt(previousUpdatedAt, ctx.now()),
    };
  }

  async function insertEntries(tx: SqlExecutor, inputs: DiaryEntryInput[]): Promise<DiaryEntry[]> {
    const created: DiaryEntry[] = [];
    const perDay = new Map<DayKey, number>();
    for (const input of inputs) {
      assertDay(input.dayKey);
      const count = perDay.get(input.dayKey) ?? (await countEntries(tx, input.dayKey));
      if (count >= NUTRITION_LIMITS.maxEntriesPerDay) {
        throw new ValidationError('You have reached the limit of 200 foods for one day.');
      }
      perDay.set(input.dayKey, count + 1);
      const entry = buildEntry(input, ctx.createId(), await nextPosition(tx, input.dayKey, input.mealKey), ctx.now().toISOString());
      await writeRecord(tx, diaryTable, ctx.userId, entry);
      created.push(entry);
    }
    return created;
  }

  const diary = {
    async listDay(day: DayKey): Promise<DiaryEntry[]> {
      assertDay(day);
      return listRecords(ctx.db, diaryTable, ctx.userId, {
        where: 'day = ?',
        params: [day],
        orderBy: 'meal_key, position, created_at',
      });
    },

    async listRange(from: DayKey, to: DayKey): Promise<DiaryEntry[]> {
      assertDay(from);
      assertDay(to);
      return listRecords(ctx.db, diaryTable, ctx.userId, {
        where: 'day >= ? AND day <= ?',
        params: [from, to],
        orderBy: 'day, meal_key, position',
      });
    },

    async add(input: DiaryEntryInput): Promise<DiaryEntry> {
      const [entry] = await ctx.db.transaction((tx) => insertEntries(tx, [input]));
      return entry!;
    },

    async update(id: string, patch: { quantity?: number; mealKey?: string; dayKey?: DayKey }): Promise<DiaryEntry> {
      return ctx.db.transaction(async (tx) => {
        const existing = await readRecord(tx, diaryTable, ctx.userId, id);
        if (!existing) throw new NotFoundError('That entry');
        const dayKey = patch.dayKey ?? existing.dayKey;
        const mealKey = patch.mealKey ?? existing.mealKey;
        const moved = dayKey !== existing.dayKey || mealKey !== existing.mealKey;
        if (moved) assertMealKey(mealKey);
        if (dayKey !== existing.dayKey && (await countEntries(tx, dayKey)) >= NUTRITION_LIMITS.maxEntriesPerDay) {
          throw new ValidationError('You have reached the limit of 200 foods for one day.');
        }
        const position = moved ? await nextPosition(tx, dayKey, mealKey) : existing.position;
        const entry = buildEntry(
          { dayKey, mealKey, food: existing.food, quantity: patch.quantity ?? existing.quantity },
          existing.id,
          position,
          existing.createdAt,
          existing.updatedAt,
        );
        await writeRecord(tx, diaryTable, ctx.userId, entry);
        return entry;
      });
    },

    remove(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, diaryTable, ctx.userId, id, ctx.now()));
    },

    async duplicate(id: string): Promise<DiaryEntry> {
      return ctx.db.transaction(async (tx) => {
        const existing = await readRecord(tx, diaryTable, ctx.userId, id);
        if (!existing) throw new NotFoundError('That entry');
        const [copy] = await insertEntries(tx, [existing]);
        return copy!;
      });
    },

    /** Copies every entry of a meal to another day and/or meal. Returns the new entries. */
    async copyMeal(params: { fromDay: DayKey; fromMeal: string; toDay: DayKey; toMeal: string }): Promise<DiaryEntry[]> {
      assertMealKey(params.toMeal);
      return ctx.db.transaction(async (tx) => {
        const source = await listRecords(tx, diaryTable, ctx.userId, {
          where: 'day = ? AND meal_key = ?',
          params: [params.fromDay, params.fromMeal],
          orderBy: 'position, created_at',
        });
        return insertEntries(
          tx,
          source.map((e) => ({ dayKey: params.toDay, mealKey: params.toMeal, food: e.food, quantity: e.quantity })),
        );
      });
    },

    /** Copies a whole day (for example "copy yesterday"), keeping each meal. */
    async copyDay(fromDay: DayKey, toDay: DayKey): Promise<DiaryEntry[]> {
      if (fromDay === toDay) throw new ValidationError('Choose a different day to copy from.');
      return ctx.db.transaction(async (tx) => {
        const source = await listRecords(tx, diaryTable, ctx.userId, {
          where: 'day = ?',
          params: [fromDay],
          orderBy: 'meal_key, position, created_at',
        });
        return insertEntries(
          tx,
          source.map((e) => ({ dayKey: toDay, mealKey: e.mealKey, food: e.food, quantity: e.quantity })),
        );
      });
    },

    /** Recently logged foods, most recent first, one per food, with the last quantity used. */
    async recentFoods(limit: number = NUTRITION_LIMITS.maxRecentFoods): Promise<{ food: FoodSnapshot; quantity: number }[]> {
      const recent = await listRecords(ctx.db, diaryTable, ctx.userId, { orderBy: 'created_at DESC', limit: 300 });
      const seen = new Set<string>();
      const out: { food: FoodSnapshot; quantity: number }[] = [];
      for (const e of recent) {
        const key = `${e.food.foodId}|${e.food.servingId}`;
        if (seen.has(e.food.foodId) || seen.has(key)) continue;
        seen.add(e.food.foodId);
        out.push({ food: e.food, quantity: e.quantity });
        if (out.length >= Math.min(limit, NUTRITION_LIMITS.maxRecentFoods)) break;
      }
      return out;
    },

    /** Totals and entry counts per day in a range. Days without entries are omitted. */
    async dailySummaries(from: DayKey, to: DayKey): Promise<Map<DayKey, { nutrients: Nutrients; entries: number }>> {
      const entries = await diary.listRange(from, to);
      const byDay = new Map<DayKey, Nutrients[]>();
      for (const e of entries) byDay.set(e.dayKey, [...(byDay.get(e.dayKey) ?? []), e.nutrients]);
      return new Map([...byDay].map(([dayKey, list]) => [dayKey, { nutrients: sumNutrients(list).totals, entries: list.length }]));
    },

    /** Nutrient totals per day in a range (for trends). Days without entries are omitted. */
    async dailyTotals(from: DayKey, to: DayKey): Promise<Map<DayKey, Nutrients>> {
      const entries = await diary.listRange(from, to);
      const byDay = new Map<DayKey, Nutrients[]>();
      for (const e of entries) byDay.set(e.dayKey, [...(byDay.get(e.dayKey) ?? []), e.nutrients]);
      return new Map([...byDay].map(([dayKey, list]) => [dayKey, sumNutrients(list).totals]));
    },
  };

  const water = {
    async listDay(day: DayKey): Promise<WaterLog[]> {
      assertDay(day);
      return listRecords(ctx.db, waterTable, ctx.userId, { where: 'day = ?', params: [day], orderBy: 'updated_at' });
    },

    async totalForDay(day: DayKey): Promise<number> {
      const logs = await water.listDay(day);
      return logs.reduce((total, log) => total + log.amountMl, 0);
    },

    async add(day: DayKey, amountMl: number): Promise<WaterLog> {
      assertDay(day);
      const amount = validate(WaterAmountSchema, amountMl);
      return ctx.db.transaction(async (tx) => {
        const logs = await listRecords(tx, waterTable, ctx.userId, { where: 'day = ?', params: [day] });
        const total = logs.reduce((t, l) => t + l.amountMl, 0);
        if (total + amount > NUTRITION_LIMITS.maxWaterPerDayMl) {
          throw new ValidationError('That is more than 20 L for one day. Check the amount.');
        }
        const nowIso = ctx.now().toISOString();
        const log: WaterLog = { id: ctx.createId(), dayKey: day, amountMl: amount, loggedAt: nowIso, createdAt: nowIso, updatedAt: nowIso };
        await writeRecord(tx, waterTable, ctx.userId, log);
        return log;
      });
    },

    remove(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, waterTable, ctx.userId, id, ctx.now()));
    },

    async dailyTotals(from: DayKey, to: DayKey): Promise<Map<DayKey, number>> {
      assertDay(from);
      assertDay(to);
      const logs = await listRecords(ctx.db, waterTable, ctx.userId, { where: 'day >= ? AND day <= ?', params: [from, to] });
      const totals = new Map<DayKey, number>();
      for (const log of logs) totals.set(log.dayKey, (totals.get(log.dayKey) ?? 0) + log.amountMl);
      return totals;
    },
  };

  const customFoods = {
    async list(search?: string): Promise<CustomFoodRecord[]> {
      const term = search?.trim().slice(0, 80);
      return listRecords(ctx.db, customFoodsTable, ctx.userId, {
        where: term ? "name LIKE ? ESCAPE '\\'" : undefined,
        params: term ? [`%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`] : [],
        orderBy: 'name COLLATE NOCASE',
      });
    },

    get(id: string): Promise<CustomFoodRecord | null> {
      return readRecord(ctx.db, customFoodsTable, ctx.userId, id);
    },

    async findByBarcode(raw: string): Promise<CustomFoodRecord | null> {
      const code = normalizeBarcode(raw);
      if (!code) return null;
      const placeholders = code.candidates.map(() => '?').join(', ');
      const [match] = await listRecords(ctx.db, customFoodsTable, ctx.userId, {
        where: `barcode IN (${placeholders})`,
        params: code.candidates,
        limit: 1,
      });
      return match ?? null;
    },

    async save(input: CustomFoodInput, id?: string): Promise<CustomFoodRecord> {
      const valid = validate(CustomFoodSchema, input);
      const barcode = valid.barcode ? (normalizeBarcode(valid.barcode)?.canonical ?? null) : null;
      return ctx.db.transaction(async (tx) => {
        const existing = id ? await readRecord(tx, customFoodsTable, ctx.userId, id) : null;
        if (id && !existing) throw new NotFoundError('That food');
        const nowIso = ctx.now().toISOString();
        const amountLabel = `${Math.round(valid.servingAmount * 10) / 10} ${valid.baseUnit}`;
        const label = valid.servingLabel.includes(amountLabel) ? valid.servingLabel : `${valid.servingLabel} (${amountLabel})`;
        const record: CustomFoodRecord = {
          id: existing?.id ?? ctx.createId(),
          name: valid.name,
          brand: valid.brand?.trim() ? valid.brand.trim() : null,
          barcode,
          baseUnit: valid.baseUnit,
          nutrientsPer100: customFoodToPer100(valid),
          servings: [{ id: 'serving', label: label.slice(0, 100), amount: valid.servingAmount }, baseServing(valid.baseUnit)],
          defaultServingId: 'serving',
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nextUpdatedAt(existing?.updatedAt, ctx.now()),
        };
        await writeRecord(tx, customFoodsTable, ctx.userId, record);
        return record;
      });
    },

    /** Past diary entries keep their own copy of the food, so they are unaffected. */
    remove(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, customFoodsTable, ctx.userId, id, ctx.now()));
    },
  };

  const favorites = {
    list(): Promise<FoodFavorite[]> {
      return listRecords(ctx.db, foodFavoritesTable, ctx.userId, { orderBy: "json_extract(doc, '$.food.name') COLLATE NOCASE" });
    },

    async set(food: FoodSnapshot, favorite: boolean): Promise<void> {
      await ctx.db.transaction(async (tx) => {
        const rows = await listRecords(tx, foodFavoritesTable, ctx.userId, { where: 'food_id = ?', params: [food.foodId] });
        if (favorite && rows.length === 0) {
          const nowIso = ctx.now().toISOString();
          await writeRecord(tx, foodFavoritesTable, ctx.userId, { id: ctx.createId(), food: cloneJson(food), createdAt: nowIso, updatedAt: nowIso });
        }
        if (!favorite) {
          for (const row of rows) await softDeleteRecord(tx, foodFavoritesTable, ctx.userId, row.id, ctx.now());
        }
      });
    },
  };

  const recipes = {
    list(): Promise<Recipe[]> {
      return listRecords(ctx.db, recipesTable, ctx.userId, { orderBy: 'name COLLATE NOCASE' });
    },

    get(id: string): Promise<Recipe | null> {
      return readRecord(ctx.db, recipesTable, ctx.userId, id);
    },

    async save(draft: RecipeDraft, id?: string): Promise<Recipe> {
      const valid = validate(RecipeSchema, draft);
      if (draft.ingredients.length === 0) throw new ValidationError('Add at least one ingredient.');
      if (draft.ingredients.length > NUTRITION_LIMITS.maxRecipeIngredients) throw new ValidationError('Up to 60 ingredients.');
      const ingredients: RecipeIngredient[] = draft.ingredients.map((i) => {
        const quantity = Math.round(validate(z.number().gt(0).max(100), i.quantity) * 1000) / 1000;
        const problem = validateQuantity(quantity, i.food.servingAmount);
        if (problem) throw new ValidationError(`${i.food.name}: ${problem}`);
        return { id: ctx.createId(), food: cloneJson(i.food), quantity, amount: computeEntry(i.food, quantity).amount };
      });
      return ctx.db.transaction(async (tx) => {
        const existing = id ? await readRecord(tx, recipesTable, ctx.userId, id) : null;
        if (id && !existing) throw new NotFoundError('That recipe');
        const nowIso = ctx.now().toISOString();
        const record: Recipe = {
          id: existing?.id ?? ctx.createId(),
          name: valid.name,
          servings: valid.servings,
          cookedWeightG: valid.cookedWeightG,
          instructions: valid.instructions?.trim() ? valid.instructions.trim() : null,
          ingredients,
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nextUpdatedAt(existing?.updatedAt, ctx.now()),
        };
        await writeRecord(tx, recipesTable, ctx.userId, record);
        return record;
      });
    },

    remove(id: string): Promise<boolean> {
      return ctx.db.transaction((tx) => softDeleteRecord(tx, recipesTable, ctx.userId, id, ctx.now()));
    },
  };

  /** Provider foods seen recently, so they can be re-logged offline. Not synced. */
  const foodCache = {
    async remember(items: readonly FoodItem[]): Promise<void> {
      if (items.length === 0) return;
      await ctx.db.transaction(async (tx) => {
        const nowIso = ctx.now().toISOString();
        for (const item of items.slice(0, 100)) {
          if (!/^(usda|off):\d{1,14}$/.test(item.id)) continue;
          await tx.run('INSERT OR REPLACE INTO food_cache (id, doc, fetched_at) VALUES (?, ?, ?)', [item.id, JSON.stringify(item), nowIso]);
        }
        await tx.run(
          'DELETE FROM food_cache WHERE id NOT IN (SELECT id FROM food_cache ORDER BY fetched_at DESC LIMIT ?)',
          [NUTRITION_LIMITS.maxCachedFoods],
        );
      });
    },

    async get(id: string): Promise<FoodItem | null> {
      const row = await ctx.db.get<{ doc: string }>('SELECT doc FROM food_cache WHERE id = ?', [id]);
      if (!row) return null;
      try {
        return JSON.parse(row.doc) as FoodItem;
      } catch {
        return null;
      }
    },
  };

  return { diary, water, customFoods, favorites, recipes, foodCache };
}

export type NutritionRepository = ReturnType<typeof createNutritionRepository>;
