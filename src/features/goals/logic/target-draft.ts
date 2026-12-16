/**
 * Editable form state for nutrition and training targets (onboarding step 3 and Settings →
 * Targets). Numbers are kept as typed text until saved, so half-typed values never jump around.
 */
import { splitMacros, type NutritionTargets } from '@/features/goals/logic/targets';
import { TargetsInputSchema } from '@/features/goals/schemas';
import { parseDecimalInput } from '@/utils/numbers';
import { flOzToMl, mlToFlOz, roundTo, type UnitSystem } from '@/utils/units';

export type TargetTextField = 'calories' | 'protein' | 'carbs' | 'fat' | 'water';

export interface TargetDraft {
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  water: string;
  workoutsPerWeek: number | null;
  trackCalories: boolean;
  trackMacros: boolean;
  trackWater: boolean;
  /** Once macros are edited by hand, changing calories stops rebalancing them. */
  macrosEdited: boolean;
}

export type TargetErrors = Partial<Record<TargetTextField | 'workoutsPerWeek', string>>;

const intText = (n: number | null) => (n === null ? '' : String(Math.round(n)));

export function waterToField(ml: number | null, system: UnitSystem): string {
  if (ml === null) return '';
  return system === 'imperial' ? String(Math.round(mlToFlOz(ml))) : String(roundTo(ml / 1000, 2));
}

export function waterUnit(system: UnitSystem): 'L' | 'fl oz' {
  return system === 'imperial' ? 'fl oz' : 'L';
}

export function draftFromTargets(targets: NutritionTargets, system: UnitSystem): TargetDraft {
  return {
    calories: intText(targets.caloriesKcal),
    protein: intText(targets.proteinG),
    carbs: intText(targets.carbsG),
    fat: intText(targets.fatG),
    water: waterToField(targets.waterMl, system),
    workoutsPerWeek: targets.workoutsPerWeek,
    trackCalories: targets.trackCalories,
    trackMacros: targets.trackMacros,
    trackWater: targets.trackWater,
    macrosEdited: false,
  };
}

/** Protein to aim for when macros are rebalanced: the estimate if known, else 25% of energy. */
export function defaultProteinFor(calories: number, estimatedProteinG: number | null): number {
  return estimatedProteinG ?? (calories * 0.25) / 4;
}

/**
 * Applies a typed calorie value. While the macros haven't been edited by hand they follow the
 * calories, so the numbers always add up.
 */
export function withCalories(draft: TargetDraft, text: string, estimatedProteinG: number | null): TargetDraft {
  const next = { ...draft, calories: text };
  if (draft.macrosEdited) return next;
  const kcal = parseDecimalInput(text);
  if (kcal === null || kcal < 1000 || kcal > 6000) return next;
  const m = splitMacros(kcal, defaultProteinFor(kcal, estimatedProteinG));
  return { ...next, protein: String(m.proteinG), carbs: String(m.carbsG), fat: String(m.fatG) };
}

export function withMacro(draft: TargetDraft, field: 'protein' | 'carbs' | 'fat', text: string): TargetDraft {
  return { ...draft, [field]: text, macrosEdited: true };
}

/** Keeps protein and splits the remaining calories between carbohydrate and fat. */
export function rebalanceMacros(draft: TargetDraft, estimatedProteinG: number | null): TargetDraft {
  const kcal = parseDecimalInput(draft.calories);
  if (kcal === null || kcal <= 0) return draft;
  const protein = parseDecimalInput(draft.protein) ?? defaultProteinFor(kcal, estimatedProteinG);
  const m = splitMacros(kcal, protein);
  return { ...draft, protein: String(m.proteinG), carbs: String(m.carbsG), fat: String(m.fatG), macrosEdited: false };
}

/** Energy implied by the macro fields (4/4/9 kcal per gram), or null if any is blank or invalid. */
export function macroCalories(draft: Pick<TargetDraft, 'protein' | 'carbs' | 'fat'>): number | null {
  const p = parseDecimalInput(draft.protein);
  const c = parseDecimalInput(draft.carbs);
  const f = parseDecimalInput(draft.fat);
  if (p === null || c === null || f === null || p < 0 || c < 0 || f < 0) return null;
  return Math.round(p * 4 + c * 4 + f * 9);
}

function parseWhole(text: string, label: string): { value: number | null; error?: string } {
  if (text.trim() === '') return { value: null };
  const n = parseDecimalInput(text);
  if (n === null || n < 0) return { value: null, error: `Enter ${label} as a number.` };
  return { value: Math.round(n) };
}

export function parseWaterField(text: string, system: UnitSystem): { value: number | null; error?: string } {
  if (text.trim() === '') return { value: null };
  const n = parseDecimalInput(text);
  if (n === null || n <= 0) return { value: null, error: 'Enter your water target as a number.' };
  const ml = system === 'imperial' ? flOzToMl(n) : n * 1000;
  return { value: Math.round(ml / 10) * 10 };
}

const FIELD_FOR_KEY: Record<string, TargetTextField | 'workoutsPerWeek'> = {
  caloriesKcal: 'calories',
  proteinG: 'protein',
  carbsG: 'carbs',
  fatG: 'fat',
  waterMl: 'water',
  workoutsPerWeek: 'workoutsPerWeek',
};

/**
 * Turns the draft into targets, checking the same limits as the database. A tracked value that
 * is blank becomes untracked, so a ring never shows a target the person removed.
 */
export function parseTargetDraft(draft: TargetDraft, system: UnitSystem): { errors: TargetErrors; targets: NutritionTargets | null } {
  const errors: TargetErrors = {};
  const calories = parseWhole(draft.calories, 'calories');
  const protein = parseWhole(draft.protein, 'protein');
  const carbs = parseWhole(draft.carbs, 'carbohydrate');
  const fat = parseWhole(draft.fat, 'fat');
  const water = parseWaterField(draft.water, system);
  if (calories.error) errors.calories = calories.error;
  if (protein.error) errors.protein = protein.error;
  if (carbs.error) errors.carbs = carbs.error;
  if (fat.error) errors.fat = fat.error;
  if (water.error) errors.water = water.error;
  if (Object.keys(errors).length > 0) return { errors, targets: null };

  const targets: NutritionTargets = {
    caloriesKcal: calories.value,
    proteinG: protein.value,
    carbsG: carbs.value,
    fatG: fat.value,
    waterMl: water.value,
    workoutsPerWeek: draft.workoutsPerWeek,
    trackCalories: draft.trackCalories && calories.value !== null,
    trackMacros: draft.trackMacros && protein.value !== null,
    trackWater: draft.trackWater && water.value !== null,
  };

  const check = TargetsInputSchema.omit({ effectiveFrom: true, primaryGoal: true, goalPace: true }).safeParse(targets);
  if (!check.success) {
    for (const issue of check.error.issues) {
      const field = FIELD_FOR_KEY[String(issue.path[0])];
      if (field && !errors[field]) {
        errors[field] =
          field === 'water' && system === 'imperial' ? 'Water target should be between 17 and 270 fl oz.' : issue.message;
      }
    }
    return { errors, targets: null };
  }
  return { errors, targets };
}
