import type { DayKey, Weekday } from '@/utils/dates';
import type { UnitSystem } from '@/utils/units';

export const SEXES = ['male', 'female', 'unspecified'] as const;
export type Sex = (typeof SEXES)[number];

export const ACTIVITY_LEVELS = ['sedentary', 'light', 'moderate', 'active', 'very_active'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

export const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const PRIMARY_GOALS = ['build_muscle', 'lose_fat', 'maintain', 'improve_fitness', 'unsure'] as const;
export type PrimaryGoal = (typeof PRIMARY_GOALS)[number];

export const GOAL_PACES = ['gentle', 'moderate'] as const;
export type GoalPace = (typeof GOAL_PACES)[number];

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'kettlebell',
  'machine',
  'cable',
  'bodyweight',
  'band',
  'bench',
  'pull_up_bar',
  'ez_bar',
  'smith_machine',
  'cardio_machine',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const DIETARY_PREFERENCES = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'halal',
  'kosher',
  'gluten_free',
  'dairy_free',
  'low_carb',
] as const;
export type DietaryPreference = (typeof DIETARY_PREFERENCES)[number];

export const ALLERGENS = ['peanuts', 'tree_nuts', 'milk', 'eggs', 'fish', 'shellfish', 'soy', 'wheat', 'sesame'] as const;
export type Allergen = (typeof ALLERGENS)[number];

export type ThemePreference = 'system' | 'dark' | 'light';

export interface MealSlot {
  key: string;
  name: string;
}

export const DEFAULT_MEAL_SLOTS: MealSlot[] = [
  { key: 'breakfast', name: 'Breakfast' },
  { key: 'lunch', name: 'Lunch' },
  { key: 'dinner', name: 'Dinner' },
  { key: 'snacks', name: 'Snacks' },
];

export const DASHBOARD_WIDGETS = [
  'personal_records',
  'weekly_goal',
  'steps',
  'sleep',
  'recovery',
  'mood',
  'meal_plan',
  'reminders',
] as const;
export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number];

export interface DashboardWidgetSetting {
  key: DashboardWidget;
  enabled: boolean;
}

export interface NotificationPreferences {
  restTimer: boolean;
  workoutReminders: boolean;
  hydrationReminders: boolean;
  mealReminders: boolean;
  weeklySummary: boolean;
  /** Local time of day, "HH:MM" (24-hour). */
  workoutReminderTime: string;
  /** Local time of day, "HH:MM" (24-hour). */
  mealReminderTime: string;
}

/** "HH:MM", 24-hour clock. */
export const REMINDER_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface PrivacyPreferences {
  /** Hides body weight numbers across the app (trend charts show shape only when false). */
  hideWeight: boolean;
  /** Hides calorie numbers; protein and hydration remain visible. */
  hideCalories: boolean;
}

export interface Profile {
  id: string;
  displayName: string | null;
  avatarPath: string | null;
  dateOfBirth: DayKey | null;
  sex: Sex | null;
  heightCm: number | null;
  unitSystem: UnitSystem;
  activityLevel: ActivityLevel | null;
  experienceLevel: ExperienceLevel | null;
  equipment: Equipment[];
  trainingDaysPerWeek: number | null;
  dietaryPreferences: DietaryPreference[];
  allergies: Allergen[];
  limitations: string | null;
  primaryGoal: PrimaryGoal | null;
  secondaryGoals: PrimaryGoal[];
  goalPace: GoalPace;
  weekStartsOn: Weekday;
  theme: ThemePreference;
  hapticsEnabled: boolean;
  autoStartRestTimer: boolean;
  defaultRestSeconds: number;
  mealSlots: MealSlot[];
  dashboardWidgets: DashboardWidgetSetting[];
  notifications: NotificationPreferences;
  privacy: PrivacyPreferences;
  onboardingCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_NOTIFICATIONS: NotificationPreferences = {
  restTimer: true,
  workoutReminders: false,
  hydrationReminders: false,
  mealReminders: false,
  weeklySummary: true,
  workoutReminderTime: '17:30',
  mealReminderTime: '20:00',
};

export const DEFAULT_PRIVACY: PrivacyPreferences = { hideWeight: false, hideCalories: false };

export const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetSetting[] = DASHBOARD_WIDGETS.map((key) => ({
  key,
  enabled: key === 'personal_records' || key === 'weekly_goal',
}));

export function createDefaultProfile(id: string, nowIso: string): Profile {
  return {
    id,
    displayName: null,
    avatarPath: null,
    dateOfBirth: null,
    sex: null,
    heightCm: null,
    unitSystem: 'metric',
    activityLevel: null,
    experienceLevel: null,
    equipment: [],
    trainingDaysPerWeek: null,
    dietaryPreferences: [],
    allergies: [],
    limitations: null,
    primaryGoal: null,
    secondaryGoals: [],
    goalPace: 'gentle',
    weekStartsOn: 1,
    theme: 'system',
    hapticsEnabled: true,
    autoStartRestTimer: true,
    defaultRestSeconds: 120,
    mealSlots: DEFAULT_MEAL_SLOTS,
    dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
    notifications: DEFAULT_NOTIFICATIONS,
    privacy: DEFAULT_PRIVACY,
    onboardingCompletedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function firstName(displayName: string | null | undefined): string | null {
  const trimmed = displayName?.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0] ?? null;
}
