/**
 * Energy expenditure estimates.
 *
 * Method: Mifflin–St Jeor resting energy equation (Mifflin et al., 1990) multiplied by a standard
 * physical-activity factor. These are population-level estimates with a typical error of ±10%,
 * which is why every target in FORM is presented as an editable estimate, not a prescription.
 */

import type { ActivityLevel, Sex } from '@/features/profile/types';

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_DESCRIPTIONS: Record<ActivityLevel, { label: string; description: string }> = {
  sedentary: { label: 'Mostly sitting', description: 'Desk job and little planned exercise.' },
  light: { label: 'Lightly active', description: 'Light exercise or lots of walking 1–3 days a week.' },
  moderate: { label: 'Moderately active', description: 'Exercise 3–5 days a week.' },
  active: { label: 'Very active', description: 'Hard exercise 6–7 days a week or an active job.' },
  very_active: { label: 'Extremely active', description: 'Physical job plus hard daily training.' },
};

export const ESTIMATE_LIMITS = {
  minAge: 13,
  maxAge: 100,
  minWeightKg: 25,
  maxWeightKg: 350,
  minHeightCm: 100,
  maxHeightCm: 250,
} as const;

export interface RestingEnergyInput {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  /** "unspecified" uses the midpoint of the male and female constants. */
  sex: Sex;
}

export class EstimateInputError extends Error {
  constructor(
    message: string,
    readonly field: 'weightKg' | 'heightCm' | 'ageYears',
  ) {
    super(message);
    this.name = 'EstimateInputError';
  }
}

export function validateEstimateInput(input: RestingEnergyInput): void {
  const { weightKg, heightCm, ageYears } = input;
  if (!Number.isFinite(weightKg) || weightKg < ESTIMATE_LIMITS.minWeightKg || weightKg > ESTIMATE_LIMITS.maxWeightKg) {
    throw new EstimateInputError('Weight is outside the supported range.', 'weightKg');
  }
  if (!Number.isFinite(heightCm) || heightCm < ESTIMATE_LIMITS.minHeightCm || heightCm > ESTIMATE_LIMITS.maxHeightCm) {
    throw new EstimateInputError('Height is outside the supported range.', 'heightCm');
  }
  if (!Number.isInteger(ageYears) || ageYears < ESTIMATE_LIMITS.minAge || ageYears > ESTIMATE_LIMITS.maxAge) {
    throw new EstimateInputError('Age is outside the supported range.', 'ageYears');
  }
}

const SEX_CONSTANT: Record<Sex, number> = { male: 5, female: -161, unspecified: -78 };

/** Resting energy expenditure in kcal/day (Mifflin–St Jeor). */
export function mifflinStJeor(input: RestingEnergyInput): number {
  validateEstimateInput(input);
  const { weightKg, heightCm, ageYears, sex } = input;
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + SEX_CONSTANT[sex];
}

/** Total daily energy expenditure estimate in kcal/day. */
export function estimateMaintenanceCalories(restingKcal: number, activity: ActivityLevel): number {
  if (!Number.isFinite(restingKcal) || restingKcal <= 0) throw new RangeError('restingKcal must be positive');
  return restingKcal * ACTIVITY_FACTORS[activity];
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Body weight at a given BMI for a height. */
export function weightAtBmi(targetBmi: number, heightCm: number): number {
  const m = heightCm / 100;
  return targetBmi * m * m;
}
