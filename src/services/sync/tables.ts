/**
 * The synced tables: how each record is stored locally and how it maps to its server row.
 * Server column limits are mirrored by client validation, so rows normally never get rejected.
 */
import { NUTRIENT_KEYS, type Nutrients, type ServingOption } from '@shared/food-model.ts';
import { safeOffImageUrl } from '@shared/normalize-off.ts';

import type { Exercise, ExerciseFavorite } from '@/features/exercises/types';
import {
  EXERCISE_CATEGORIES,
  MOVEMENT_PATTERNS,
  MUSCLES,
  TRACKING_TYPES,
} from '@/features/exercises/types';
import type { StoredTargets } from '@/features/goals/types';
import type {
  CustomFoodRecord,
  DiaryEntry,
  FoodFavorite,
  FoodSnapshot,
  Recipe,
  RecipeIngredient,
  WaterLog,
} from '@/features/nutrition/types';
import {
  ACTIVITY_LEVELS,
  ALLERGENS,
  DASHBOARD_WIDGETS,
  DEFAULT_DASHBOARD_WIDGETS,
  DEFAULT_MEAL_SLOTS,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_PRIVACY,
  DIETARY_PREFERENCES,
  EQUIPMENT,
  EXPERIENCE_LEVELS,
  GOAL_PACES,
  PRIMARY_GOALS,
  type DashboardWidgetSetting,
  type MealSlot,
  type Profile,
  SEXES,
} from '@/features/profile/types';
import { normalizeWidgets } from '@/features/profile/logic/dashboard-widgets';
import type { BodyMeasurement } from '@/features/progress/types';
import type { Routine, RoutineExercise, SessionExercise, WorkoutSession } from '@/features/workouts/types';
import type { SqlParam } from '@/services/database/types';
import {
  arr,
  bool,
  day,
  dayOrNull,
  iso,
  isoOrNull,
  num,
  numOrNull,
  obj,
  oneOf,
  oneOfOrNull,
  reminderTime,
  round,
  type Row,
  str,
  strArr,
  strOrNull,
} from '@/services/sync/coerce';
import { toDayKey, type Weekday } from '@/utils/dates';
import { stripUnsafeText } from '@/utils/text';

export interface SyncEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncTable<T extends SyncEntity> {
  name: SyncTableName;
  /** Local query columns besides id, user_id, doc, updated_at and deleted_at. */
  columns: Readonly<Record<string, (entity: T) => SqlParam>>;
  /** Column that holds the owner on the server (profiles are keyed by the user id itself). */
  ownerColumn: 'user_id' | 'id';
  /** Whether the server table has a deleted_at tombstone column. */
  softDelete: boolean;
  toServer(entity: T, userId: string, deletedAt: string | null): Row;
  fromServer(row: Row): { entity: T; deletedAt: string | null } | null;
}

/** Push order respects references: custom exercises before routines and sessions that use them. */
export const SYNC_TABLE_NAMES = [
  'profiles',
  'exercises',
  'exercise_favorites',
  'nutrition_targets',
  'body_measurements',
  'routines',
  'workout_sessions',
  'custom_foods',
  'food_favorites',
  'recipes',
  'diary_entries',
  'water_logs',
] as const;
export type SyncTableName = (typeof SYNC_TABLE_NAMES)[number];

const EPOCH = '1970-01-01T00:00:00.000Z';

function common(row: Row) {
  const updatedAt = iso(row.updated_at, EPOCH);
  return {
    id: str(row.id),
    createdAt: iso(row.created_at, updatedAt),
    updatedAt,
    deletedAt: isoOrNull(row.deleted_at),
  };
}

function base(entity: SyncEntity, userId: string, deletedAt: string | null): Row {
  return {
    id: entity.id,
    user_id: userId,
    created_at: entity.createdAt,
    updated_at: entity.updatedAt,
    deleted_at: deletedAt,
  };
}

function nutrients(value: unknown): Nutrients {
  const source = obj(value);
  const out: Nutrients = {};
  for (const key of NUTRIENT_KEYS) {
    const v = numOrNull(source[key]);
    if (v !== null && v >= 0) out[key] = v;
  }
  return out;
}

function foodSnapshot(value: unknown): FoodSnapshot | null {
  const f = obj(value);
  const foodId = str(f.foodId);
  const name = str(f.name);
  const servingAmount = num(f.servingAmount, 0);
  if (!foodId || !name || !(servingAmount > 0)) return null;
  return {
    foodId,
    source: oneOf(f.source, ['usda', 'off', 'custom', 'recipe', 'bundled'] as const, 'custom'),
    name,
    brand: strOrNull(f.brand),
    baseUnit: oneOf(f.baseUnit, ['g', 'ml'] as const, 'g'),
    nutrientsPer100: nutrients(f.nutrientsPer100),
    servingId: str(f.servingId, 'serving'),
    servingLabel: str(f.servingLabel, `${servingAmount} g`),
    servingAmount,
    imageUrl: safeOffImageUrl(f.imageUrl) ?? null,
  };
}

function servingOptions(value: unknown): ServingOption[] {
  return arr(value)
    .map(obj)
    .filter((s) => typeof s.id === 'string' && typeof s.label === 'string' && num(s.amount, 0) > 0)
    .map((s) => ({ id: str(s.id), label: str(s.label), amount: num(s.amount) }));
}

// ── Profile ──────────────────────────────────────────────────────────────────

/** The same rules the profile editor applies: 1–8 meals, unique keys, plain non-empty names. */
function mealSlots(value: unknown): MealSlot[] {
  const seen = new Set<string>();
  const slots: MealSlot[] = [];
  for (const s of arr(value).map(obj)) {
    if (typeof s.key !== 'string' || !/^[a-z0-9_]{1,40}$/.test(s.key) || seen.has(s.key) || typeof s.name !== 'string') continue;
    const name = stripUnsafeText(s.name).slice(0, 40).trim();
    if (!name) continue;
    seen.add(s.key);
    slots.push({ key: s.key, name });
    if (slots.length === 8) break;
  }
  return slots.length > 0 ? slots : DEFAULT_MEAL_SLOTS;
}

/** Saved order, no duplicates or unknown keys, then any widget the list doesn't mention (off). */
function dashboardWidgets(value: unknown): DashboardWidgetSetting[] {
  const saved = arr(value)
    .map(obj)
    .filter((w) => typeof w.key === 'string' && (DASHBOARD_WIDGETS as readonly string[]).includes(w.key))
    .map((w) => ({ key: w.key as DashboardWidgetSetting['key'], enabled: bool(w.enabled, false) }));
  return saved.length > 0 ? normalizeWidgets(saved) : DEFAULT_DASHBOARD_WIDGETS;
}

export const profilesTable: SyncTable<Profile> = {
  name: 'profiles',
  columns: {},
  ownerColumn: 'id',
  softDelete: false,
  toServer: (p) => ({
    id: p.id,
    display_name: p.displayName && stripUnsafeText(p.displayName) ? stripUnsafeText(p.displayName).slice(0, 80) : null,
    avatar_path: p.avatarPath,
    date_of_birth: p.dateOfBirth,
    sex: p.sex,
    height_cm: round(p.heightCm, 1),
    unit_system: p.unitSystem,
    activity_level: p.activityLevel,
    experience_level: p.experienceLevel,
    equipment: p.equipment,
    training_days_per_week: p.trainingDaysPerWeek,
    dietary_preferences: p.dietaryPreferences,
    allergies: p.allergies,
    limitations: p.limitations,
    primary_goal: p.primaryGoal,
    secondary_goals: p.secondaryGoals,
    goal_pace: p.goalPace,
    week_starts_on: p.weekStartsOn,
    theme: p.theme,
    haptics_enabled: p.hapticsEnabled,
    auto_start_rest_timer: p.autoStartRestTimer,
    default_rest_seconds: p.defaultRestSeconds,
    meal_slots: p.mealSlots,
    dashboard_widgets: p.dashboardWidgets,
    notifications: p.notifications,
    privacy: p.privacy,
    onboarding_completed_at: p.onboardingCompletedAt,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  }),
  fromServer(row) {
    const c = common(row);
    if (!c.id) return null;
    const notifications = obj(row.notifications);
    const privacy = obj(row.privacy);
    return {
      deletedAt: null,
      entity: {
        id: c.id,
        displayName: strOrNull(row.display_name),
        avatarPath: strOrNull(row.avatar_path),
        dateOfBirth: dayOrNull(row.date_of_birth),
        sex: oneOfOrNull(row.sex, SEXES),
        heightCm: numOrNull(row.height_cm),
        unitSystem: oneOf(row.unit_system, ['metric', 'imperial'] as const, 'metric'),
        activityLevel: oneOfOrNull(row.activity_level, ACTIVITY_LEVELS),
        experienceLevel: oneOfOrNull(row.experience_level, EXPERIENCE_LEVELS),
        equipment: strArr(row.equipment, EQUIPMENT),
        trainingDaysPerWeek: numOrNull(row.training_days_per_week),
        dietaryPreferences: strArr(row.dietary_preferences, DIETARY_PREFERENCES),
        allergies: strArr(row.allergies, ALLERGENS),
        limitations: strOrNull(row.limitations),
        primaryGoal: oneOfOrNull(row.primary_goal, PRIMARY_GOALS),
        secondaryGoals: strArr(row.secondary_goals, PRIMARY_GOALS),
        goalPace: oneOf(row.goal_pace, GOAL_PACES, 'gentle'),
        weekStartsOn: Math.min(6, Math.max(0, Math.round(num(row.week_starts_on, 1)))) as Weekday,
        theme: oneOf(row.theme, ['system', 'dark', 'light'] as const, 'system'),
        hapticsEnabled: bool(row.haptics_enabled, true),
        autoStartRestTimer: bool(row.auto_start_rest_timer, true),
        defaultRestSeconds: num(row.default_rest_seconds, 120),
        mealSlots: mealSlots(row.meal_slots),
        dashboardWidgets: dashboardWidgets(row.dashboard_widgets),
        notifications: {
          restTimer: bool(notifications.restTimer, DEFAULT_NOTIFICATIONS.restTimer),
          workoutReminders: bool(notifications.workoutReminders, DEFAULT_NOTIFICATIONS.workoutReminders),
          hydrationReminders: bool(notifications.hydrationReminders, DEFAULT_NOTIFICATIONS.hydrationReminders),
          mealReminders: bool(notifications.mealReminders, DEFAULT_NOTIFICATIONS.mealReminders),
          weeklySummary: bool(notifications.weeklySummary, DEFAULT_NOTIFICATIONS.weeklySummary),
          workoutReminderTime: reminderTime(notifications.workoutReminderTime, DEFAULT_NOTIFICATIONS.workoutReminderTime),
          mealReminderTime: reminderTime(notifications.mealReminderTime, DEFAULT_NOTIFICATIONS.mealReminderTime),
        },
        privacy: {
          hideWeight: bool(privacy.hideWeight, DEFAULT_PRIVACY.hideWeight),
          hideCalories: bool(privacy.hideCalories, DEFAULT_PRIVACY.hideCalories),
        },
        onboardingCompletedAt: isoOrNull(row.onboarding_completed_at),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

// ── Targets & measurements ───────────────────────────────────────────────────

const int = (v: number | null) => (v === null ? null : Math.round(v));

export const targetsTable: SyncTable<StoredTargets> = {
  name: 'nutrition_targets',
  columns: { effective_from: (t) => t.effectiveFrom },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (t, userId, deletedAt) => ({
    ...base(t, userId, deletedAt),
    effective_from: t.effectiveFrom,
    primary_goal: t.primaryGoal,
    goal_pace: t.goalPace,
    calories_kcal: int(t.caloriesKcal),
    protein_g: int(t.proteinG),
    carbs_g: int(t.carbsG),
    fat_g: int(t.fatG),
    water_ml: int(t.waterMl),
    workouts_per_week: int(t.workoutsPerWeek),
    track_calories: t.trackCalories,
    track_macros: t.trackMacros,
    track_water: t.trackWater,
    approved_at: t.approvedAt,
  }),
  fromServer(row) {
    const c = common(row);
    const effectiveFrom = dayOrNull(row.effective_from);
    if (!c.id || !effectiveFrom) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        effectiveFrom,
        primaryGoal: oneOf(row.primary_goal, PRIMARY_GOALS, 'maintain'),
        goalPace: oneOf(row.goal_pace, GOAL_PACES, 'gentle'),
        caloriesKcal: numOrNull(row.calories_kcal),
        proteinG: numOrNull(row.protein_g),
        carbsG: numOrNull(row.carbs_g),
        fatG: numOrNull(row.fat_g),
        waterMl: numOrNull(row.water_ml),
        workoutsPerWeek: numOrNull(row.workouts_per_week),
        trackCalories: bool(row.track_calories, true),
        trackMacros: bool(row.track_macros, true),
        trackWater: bool(row.track_water, true),
        approvedAt: iso(row.approved_at, c.createdAt),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const measurementsTable: SyncTable<BodyMeasurement> = {
  name: 'body_measurements',
  columns: { measured_on: (m) => m.dayKey },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (m, userId, deletedAt) => ({
    ...base(m, userId, deletedAt),
    measured_on: m.dayKey,
    weight_kg: round(m.weightKg, 2),
    body_fat_pct: round(m.bodyFatPct, 1),
    waist_cm: round(m.waistCm, 1),
    notes: m.notes,
  }),
  fromServer(row) {
    const c = common(row);
    const dayKey = dayOrNull(row.measured_on);
    if (!c.id || !dayKey) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        dayKey,
        weightKg: numOrNull(row.weight_kg),
        bodyFatPct: numOrNull(row.body_fat_pct),
        waistCm: numOrNull(row.waist_cm),
        notes: strOrNull(row.notes),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

// ── Exercises ────────────────────────────────────────────────────────────────

export type CustomExercise = Exercise & SyncEntity;

export const exercisesTable: SyncTable<CustomExercise> = {
  name: 'exercises',
  columns: {},
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (e, userId, deletedAt) => ({
    ...base(e, userId, deletedAt),
    name: e.name,
    aliases: e.aliases,
    description: e.description,
    instructions: e.instructions,
    start_position: e.startPosition,
    end_position: e.endPosition,
    primary_muscles: e.primaryMuscles,
    secondary_muscles: e.secondaryMuscles,
    equipment: e.equipment,
    difficulty: e.difficulty,
    movement_pattern: e.movementPattern,
    category: e.category,
    tracking_type: e.trackingType,
    common_mistakes: e.commonMistakes,
    safety_notes: e.safetyNotes,
    media: null,
    source: 'user',
  }),
  fromServer(row) {
    const c = common(row);
    const name = str(row.name);
    if (!c.id || !name) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        name,
        aliases: strArr(row.aliases),
        description: str(row.description),
        instructions: strArr(row.instructions),
        startPosition: str(row.start_position),
        endPosition: str(row.end_position),
        primaryMuscles: strArr(row.primary_muscles, MUSCLES),
        secondaryMuscles: strArr(row.secondary_muscles, MUSCLES),
        equipment: strArr(row.equipment, EQUIPMENT),
        difficulty: oneOf(row.difficulty, EXPERIENCE_LEVELS, 'beginner'),
        movementPattern: oneOf(row.movement_pattern, MOVEMENT_PATTERNS, 'isolation'),
        category: oneOf(row.category, EXERCISE_CATEGORIES, 'strength'),
        trackingType: oneOf(row.tracking_type, TRACKING_TYPES, 'weight_reps'),
        commonMistakes: strArr(row.common_mistakes),
        safetyNotes: strArr(row.safety_notes),
        media: null,
        isCustom: true,
        source: 'You',
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const exerciseFavoritesTable: SyncTable<ExerciseFavorite> = {
  name: 'exercise_favorites',
  columns: { exercise_id: (f) => f.exerciseId },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (f, userId, deletedAt) => ({ ...base(f, userId, deletedAt), exercise_id: f.exerciseId }),
  fromServer(row) {
    const c = common(row);
    const exerciseId = str(row.exercise_id);
    if (!c.id || !exerciseId) return null;
    return { deletedAt: c.deletedAt, entity: { id: c.id, exerciseId, createdAt: c.createdAt, updatedAt: c.updatedAt } };
  },
};

// ── Workouts ─────────────────────────────────────────────────────────────────

export const routinesTable: SyncTable<Routine> = {
  name: 'routines',
  columns: { position: (r) => r.position, archived_at: (r) => r.archivedAt },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (r, userId, deletedAt) => ({
    ...base(r, userId, deletedAt),
    name: r.name,
    notes: r.notes,
    scheduled_weekdays: r.scheduledWeekdays,
    position: r.position,
    archived_at: r.archivedAt,
    exercises: r.exercises,
  }),
  fromServer(row) {
    const c = common(row);
    const name = str(row.name);
    if (!c.id || !name) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        name,
        notes: strOrNull(row.notes),
        scheduledWeekdays: arr<number>(row.scheduled_weekdays).filter(
          (d): d is Weekday => Number.isInteger(d) && d >= 0 && d <= 6,
        ),
        position: num(row.position),
        archivedAt: isoOrNull(row.archived_at),
        exercises: arr<RoutineExercise>(row.exercises),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const sessionsTable: SyncTable<WorkoutSession> = {
  name: 'workout_sessions',
  columns: { started_at: (s) => s.startedAt, status: (s) => s.status },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (s, userId, deletedAt) => ({
    ...base(s, userId, deletedAt),
    routine_id: s.routineId,
    name: s.name,
    started_at: s.startedAt,
    ended_at: s.endedAt,
    status: s.status,
    notes: s.notes,
    rating: s.rating,
    bodyweight_kg: round(s.bodyweightKg, 2),
    exercises: s.exercises,
  }),
  fromServer(row) {
    const c = common(row);
    const startedAt = isoOrNull(row.started_at);
    if (!c.id || !startedAt) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        routineId: strOrNull(row.routine_id),
        name: str(row.name, 'Workout'),
        startedAt,
        endedAt: isoOrNull(row.ended_at),
        status: oneOf(row.status, ['active', 'completed', 'discarded'] as const, 'completed'),
        notes: strOrNull(row.notes),
        rating: numOrNull(row.rating),
        bodyweightKg: numOrNull(row.bodyweight_kg),
        exercises: arr<SessionExercise>(row.exercises),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

// ── Nutrition ────────────────────────────────────────────────────────────────

export const customFoodsTable: SyncTable<CustomFoodRecord> = {
  name: 'custom_foods',
  columns: { name: (f) => f.name, barcode: (f) => f.barcode },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (f, userId, deletedAt) => ({
    ...base(f, userId, deletedAt),
    name: f.name,
    brand: f.brand,
    barcode: f.barcode,
    base_unit: f.baseUnit,
    nutrients_per_100: f.nutrientsPer100,
    servings: f.servings,
    default_serving_id: f.defaultServingId,
  }),
  fromServer(row) {
    const c = common(row);
    const name = str(row.name);
    const servings = servingOptions(row.servings);
    if (!c.id || !name || servings.length === 0) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        name,
        brand: strOrNull(row.brand),
        barcode: strOrNull(row.barcode),
        baseUnit: oneOf(row.base_unit, ['g', 'ml'] as const, 'g'),
        nutrientsPer100: nutrients(row.nutrients_per_100),
        servings,
        defaultServingId: str(row.default_serving_id, servings[0]!.id),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const foodFavoritesTable: SyncTable<FoodFavorite> = {
  name: 'food_favorites',
  columns: { food_id: (f) => f.food.foodId },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (f, userId, deletedAt) => ({ ...base(f, userId, deletedAt), food_id: f.food.foodId, food: f.food }),
  fromServer(row) {
    const c = common(row);
    const food = foodSnapshot(row.food);
    if (!c.id || !food) return null;
    return { deletedAt: c.deletedAt, entity: { id: c.id, food, createdAt: c.createdAt, updatedAt: c.updatedAt } };
  },
};

export const recipesTable: SyncTable<Recipe> = {
  name: 'recipes',
  columns: { name: (r) => r.name },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (r, userId, deletedAt) => ({
    ...base(r, userId, deletedAt),
    name: r.name,
    servings: r.servings,
    cooked_weight_g: round(r.cookedWeightG, 1),
    instructions: r.instructions,
    ingredients: r.ingredients,
  }),
  fromServer(row) {
    const c = common(row);
    const name = str(row.name);
    if (!c.id || !name) return null;
    const ingredients = arr(row.ingredients)
      .map(obj)
      .map((i): RecipeIngredient | null => {
        const food = foodSnapshot(i.food);
        return food && typeof i.id === 'string'
          ? { id: i.id, food, quantity: num(i.quantity, 1), amount: num(i.amount, food.servingAmount) }
          : null;
      })
      .filter((i): i is RecipeIngredient => i !== null);
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        name,
        servings: Math.max(1, Math.round(num(row.servings, 1))),
        cookedWeightG: numOrNull(row.cooked_weight_g),
        instructions: strOrNull(row.instructions),
        ingredients,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const diaryTable: SyncTable<DiaryEntry> = {
  name: 'diary_entries',
  columns: {
    day: (e) => e.dayKey,
    meal_key: (e) => e.mealKey,
    position: (e) => e.position,
    created_at: (e) => e.createdAt,
  },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (e, userId, deletedAt) => ({
    ...base(e, userId, deletedAt),
    day: e.dayKey,
    meal_key: e.mealKey,
    food: e.food,
    quantity: round(e.quantity, 3),
    amount: round(e.amount, 3),
    nutrients: e.nutrients,
    position: e.position,
  }),
  fromServer(row) {
    const c = common(row);
    const food = foodSnapshot(row.food);
    if (!c.id || !food) return null;
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        dayKey: day(row.day, toDayKey(new Date(c.createdAt))),
        mealKey: str(row.meal_key, 'snacks'),
        food,
        quantity: num(row.quantity, 1),
        amount: num(row.amount, food.servingAmount),
        nutrients: nutrients(row.nutrients),
        position: num(row.position),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const waterTable: SyncTable<WaterLog> = {
  name: 'water_logs',
  columns: { day: (w) => w.dayKey },
  ownerColumn: 'user_id',
  softDelete: true,
  toServer: (w, userId, deletedAt) => ({
    ...base(w, userId, deletedAt),
    day: w.dayKey,
    amount_ml: Math.round(w.amountMl),
    logged_at: w.loggedAt,
  }),
  fromServer(row) {
    const c = common(row);
    const amountMl = num(row.amount_ml, 0);
    if (!c.id || amountMl <= 0) return null;
    const loggedAt = iso(row.logged_at, c.createdAt);
    return {
      deletedAt: c.deletedAt,
      entity: {
        id: c.id,
        dayKey: day(row.day, toDayKey(new Date(loggedAt))),
        amountMl,
        loggedAt,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      },
    };
  },
};

export const SYNC_TABLES: Readonly<Record<SyncTableName, SyncTable<any>>> = {
  profiles: profilesTable,
  exercises: exercisesTable,
  exercise_favorites: exerciseFavoritesTable,
  nutrition_targets: targetsTable,
  body_measurements: measurementsTable,
  routines: routinesTable,
  workout_sessions: sessionsTable,
  custom_foods: customFoodsTable,
  food_favorites: foodFavoritesTable,
  recipes: recipesTable,
  diary_entries: diaryTable,
  water_logs: waterTable,
};
