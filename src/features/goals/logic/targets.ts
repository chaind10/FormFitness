/**
 * Personalised starting targets.
 *
 * Safety principles (enforced here, not in the UI):
 * - Targets are estimates the user must explicitly approve, and can edit or disable.
 * - No aggressive deficits: at most 15% below estimated maintenance, never below the resting
 *   estimate or 1,200 kcal (unless maintenance itself is lower, in which case no deficit is set).
 * - Under 18: no calorie deficit or surplus is ever generated, and protein is kept moderate.
 */

import {
  bmi,
  estimateMaintenanceCalories,
  mifflinStJeor,
  weightAtBmi,
} from '@/features/goals/logic/energy';
import type {
  ActivityLevel,
  ExperienceLevel,
  GoalPace,
  PrimaryGoal,
  Sex,
} from '@/features/profile/types';
import { InputRangeError } from '@/utils/errors';
import { clamp } from '@/utils/numbers';

export const ADULT_AGE = 18;
export const MIN_SUPPORTED_AGE = 13;
export const ABSOLUTE_MIN_CALORIES = 1200;

export interface NutritionTargets {
  caloriesKcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  waterMl: number | null;
  workoutsPerWeek: number | null;
  trackCalories: boolean;
  trackMacros: boolean;
  trackWater: boolean;
}

export interface TargetInput {
  ageYears: number | null;
  sex: Sex | null;
  heightCm: number | null;
  weightKg: number | null;
  activityLevel: ActivityLevel | null;
  experienceLevel: ExperienceLevel | null;
  goal: PrimaryGoal;
  pace: GoalPace;
  preferredTrainingDays: number | null;
}

export type MissingInput = 'age' | 'height' | 'weight' | 'activity';

export interface TargetEstimate {
  targets: NutritionTargets;
  restingKcal: number | null;
  maintenanceKcal: number | null;
  /** Applied adjustment relative to maintenance, e.g. -0.1 for 10% below. */
  adjustment: number;
  isMinor: boolean;
  missing: MissingInput[];
  /** Plain-language explanations shown on the review screen. */
  notes: string[];
}

export const GOAL_ADJUSTMENTS: Record<PrimaryGoal, Record<GoalPace, number>> = {
  build_muscle: { gentle: 0.05, moderate: 0.1 },
  lose_fat: { gentle: -0.1, moderate: -0.15 },
  maintain: { gentle: 0, moderate: 0 },
  improve_fitness: { gentle: 0, moderate: 0 },
  unsure: { gentle: 0, moderate: 0 },
};

/** Grams of protein per kg of reference body weight. */
export const PROTEIN_PER_KG: Record<PrimaryGoal, number> = {
  build_muscle: 1.8,
  lose_fat: 2.0,
  maintain: 1.4,
  improve_fitness: 1.4,
  unsure: 1.4,
};
const MINOR_PROTEIN_PER_KG_CAP = 1.4;

export function isMinorAge(ageYears: number | null | undefined): boolean {
  return ageYears !== null && ageYears !== undefined && ageYears < ADULT_AGE;
}

export function roundToNearest(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/**
 * Reference weight for protein targets. Above BMI 30, an adjusted weight is used so targets stay
 * realistic (ideal weight at BMI 25 plus 40% of the excess — the clinical "adjusted body weight").
 */
export function proteinReferenceWeightKg(weightKg: number, heightCm: number | null): number {
  if (!heightCm) return weightKg;
  if (bmi(weightKg, heightCm) <= 30) return weightKg;
  const ideal = weightAtBmi(25, heightCm);
  return ideal + 0.4 * (weightKg - ideal);
}

export function proteinTargetGrams(
  weightKg: number,
  heightCm: number | null,
  goal: PrimaryGoal,
  isMinor: boolean,
): number {
  const perKg = isMinor ? Math.min(PROTEIN_PER_KG[goal], MINOR_PROTEIN_PER_KG_CAP) : PROTEIN_PER_KG[goal];
  return roundToNearest(proteinReferenceWeightKg(weightKg, heightCm) * perKg, 5);
}

/**
 * Splits calories into macronutrients: protein first (capped at 40% of energy), fat at 30% of
 * energy, carbohydrates fill the remainder (always ≥ 30% of energy).
 */
export function splitMacros(caloriesKcal: number, desiredProteinG: number): {
  proteinG: number;
  carbsG: number;
  fatG: number;
} {
  if (!Number.isFinite(caloriesKcal) || caloriesKcal <= 0) return { proteinG: 0, carbsG: 0, fatG: 0 };
  const protein = Math.max(0, Math.min(desiredProteinG, (caloriesKcal * 0.4) / 4));
  const fat = (caloriesKcal * 0.3) / 9;
  const carbs = Math.max(0, (caloriesKcal - protein * 4 - fat * 9) / 4);
  return { proteinG: Math.round(protein), carbsG: Math.round(carbs), fatG: Math.round(fat) };
}

/** Daily fluid target: ~35 ml per kg, between 1.5 and 4 L, rounded to 100 ml. */
export function waterTargetMl(weightKg: number | null): number {
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return 2000;
  return roundToNearest(clamp(weightKg * 35, 1500, 4000), 100);
}

export function suggestedWorkoutsPerWeek(
  experience: ExperienceLevel | null,
  goal: PrimaryGoal,
  preferred: number | null,
): number {
  const base = experience === 'advanced' ? 4 : experience === 'intermediate' ? 4 : 3;
  const goalAdjusted = goal === 'build_muscle' && experience === 'advanced' ? 5 : base;
  if (preferred === null || !Number.isInteger(preferred) || preferred < 1) return goalAdjusted;
  // Respect the user's availability, but keep at least one rest day.
  return clamp(preferred, 1, 6);
}

export function estimateTargets(input: TargetInput): TargetEstimate {
  const notes: string[] = [];
  const missing: MissingInput[] = [];
  const isMinor = isMinorAge(input.ageYears);

  if (input.ageYears === null) missing.push('age');
  if (input.heightCm === null) missing.push('height');
  if (input.weightKg === null) missing.push('weight');
  if (input.activityLevel === null) missing.push('activity');

  if (input.ageYears !== null && input.ageYears < MIN_SUPPORTED_AGE) {
    throw new InputRangeError('FORM is not available for people under 13.');
  }

  let restingKcal: number | null = null;
  let maintenanceKcal: number | null = null;
  let caloriesKcal: number | null = null;
  let adjustment = 0;

  if (missing.length === 0) {
    const sex: Sex = input.sex ?? 'unspecified';
    restingKcal = mifflinStJeor({
      weightKg: input.weightKg!,
      heightCm: input.heightCm!,
      ageYears: input.ageYears!,
      sex,
    });
    maintenanceKcal = estimateMaintenanceCalories(restingKcal, input.activityLevel!);
    adjustment = isMinor ? 0 : GOAL_ADJUSTMENTS[input.goal][input.pace];

    let target = maintenanceKcal * (1 + adjustment);
    if (adjustment < 0) {
      const floor = Math.max(restingKcal, ABSOLUTE_MIN_CALORIES);
      if (maintenanceKcal <= floor) {
        target = maintenanceKcal;
        adjustment = 0;
        notes.push('Your estimated needs are already modest, so we kept your target at maintenance.');
      } else if (target < floor) {
        target = floor;
        adjustment = floor / maintenanceKcal - 1;
      }
    }
    caloriesKcal = roundToNearest(target, 10);

    notes.push(
      `We estimate you use about ${roundToNearest(maintenanceKcal, 10).toLocaleString('en-US')} kcal a day, based on your body and activity level.`,
    );
    if (sex === 'unspecified') {
      notes.push('Without a sex input we use an average of the two standard formulas, which is a little less precise.');
    }
    if (isMinor) {
      notes.push(
        'Because you are under 18, FORM never sets calorie deficits or surpluses. Growing bodies need consistent, adequate fuel — talk to a doctor or registered dietitian before changing how much you eat.',
      );
    } else if (adjustment < 0) {
      notes.push(
        `To lose fat gradually, your target is about ${Math.round(Math.abs(adjustment) * 100)}% below that. Slow changes are easier to sustain and help protect muscle.`,
      );
    } else if (adjustment > 0) {
      notes.push(
        `To support muscle growth, your target is about ${Math.round(adjustment * 100)}% above that — a small surplus limits unnecessary fat gain.`,
      );
    }
  } else {
    notes.push('Add your age, height, weight and activity level to get a calorie estimate. You can also set your own targets.');
  }

  let proteinG: number | null = null;
  let carbsG: number | null = null;
  let fatG: number | null = null;
  if (input.weightKg !== null) {
    const desiredProtein = proteinTargetGrams(input.weightKg, input.heightCm, input.goal, isMinor);
    if (caloriesKcal !== null) {
      ({ proteinG, carbsG, fatG } = splitMacros(caloriesKcal, desiredProtein));
    } else {
      proteinG = desiredProtein;
    }
    notes.push('Protein helps your muscles recover and keeps you full. Your target is based on your body weight.');
  }

  const waterMl = waterTargetMl(input.weightKg);
  if (input.weightKg === null) {
    notes.push('Your water target is a general starting point of 2 L. Needs rise with heat and exercise.');
  }

  return {
    targets: {
      caloriesKcal,
      proteinG,
      carbsG,
      fatG,
      waterMl,
      workoutsPerWeek: suggestedWorkoutsPerWeek(input.experienceLevel, input.goal, input.preferredTrainingDays),
      trackCalories: caloriesKcal !== null,
      trackMacros: proteinG !== null,
      trackWater: true,
    },
    restingKcal: restingKcal === null ? null : Math.round(restingKcal),
    maintenanceKcal: maintenanceKcal === null ? null : Math.round(maintenanceKcal),
    adjustment,
    isMinor,
    missing,
    notes,
  };
}

/**
 * Validates targets a user typed manually. Returns human-readable problems; an empty array means
 * acceptable. Minors cannot set calorie targets below their estimated maintenance.
 */
export function reviewManualTargets(
  targets: Pick<NutritionTargets, 'caloriesKcal' | 'proteinG' | 'carbsG' | 'fatG' | 'waterMl'>,
  context: { isMinor: boolean; maintenanceKcal: number | null },
): string[] {
  const problems: string[] = [];
  const { caloriesKcal, proteinG, carbsG, fatG, waterMl } = targets;
  if (caloriesKcal !== null) {
    if (caloriesKcal < 1000 || caloriesKcal > 6000) problems.push('Calorie target should be between 1,000 and 6,000 kcal.');
    if (context.isMinor && context.maintenanceKcal !== null && caloriesKcal < context.maintenanceKcal * 0.95) {
      problems.push('For people under 18, FORM does not support targets below estimated needs.');
    }
    if (proteinG !== null && carbsG !== null && fatG !== null) {
      const fromMacros = proteinG * 4 + carbsG * 4 + fatG * 9;
      if (Math.abs(fromMacros - caloriesKcal) > Math.max(100, caloriesKcal * 0.1)) {
        problems.push('Your macro targets add up to a different calorie total than your calorie target.');
      }
    }
  }
  if (proteinG !== null && (proteinG < 0 || proteinG > 400)) problems.push('Protein target should be between 0 and 400 g.');
  if (carbsG !== null && (carbsG < 0 || carbsG > 1000)) problems.push('Carbohydrate target should be between 0 and 1,000 g.');
  if (fatG !== null && (fatG < 0 || fatG > 400)) problems.push('Fat target should be between 0 and 400 g.');
  if (waterMl !== null && (waterMl < 500 || waterMl > 8000)) problems.push('Water target should be between 0.5 and 8 L.');
  return problems;
}
