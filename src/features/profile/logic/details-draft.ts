/**
 * The editable "about you" details (onboarding step 2 and Settings → Body & training). Kept as
 * pure functions so unit conversion and validation are testable without rendering.
 */
import type { ProfilePatch } from '@/features/profile/repository';
import {
  birthDateToParts,
  heightToFields,
  parseBirthDate,
  parseHeight,
  parseWeight,
  weightToField,
  type BirthDateParts,
  type HeightFields,
} from '@/features/profile/logic/body-input';
import type {
  ActivityLevel,
  Allergen,
  DietaryPreference,
  Equipment,
  ExperienceLevel,
  Profile,
  Sex,
} from '@/features/profile/types';
import type { DayKey } from '@/utils/dates';
import type { UnitSystem } from '@/utils/units';

export const LIMITATIONS_MAX = 1000;

export interface DetailsDraft {
  unitSystem: UnitSystem;
  birth: BirthDateParts;
  sex: Sex | null;
  height: HeightFields;
  weight: string;
  activityLevel: ActivityLevel | null;
  experienceLevel: ExperienceLevel | null;
  trainingDaysPerWeek: number | null;
  equipment: Equipment[];
  dietaryPreferences: DietaryPreference[];
  allergies: Allergen[];
  limitations: string;
}

export interface DetailsErrors {
  birth?: string;
  height?: string;
  weight?: string;
  limitations?: string;
}

export function draftFromProfile(profile: Profile, latestWeightKg: number | null): DetailsDraft {
  return {
    unitSystem: profile.unitSystem,
    birth: birthDateToParts(profile.dateOfBirth),
    sex: profile.sex,
    height: heightToFields(profile.heightCm),
    weight: weightToField(latestWeightKg, profile.unitSystem),
    activityLevel: profile.activityLevel,
    experienceLevel: profile.experienceLevel,
    trainingDaysPerWeek: profile.trainingDaysPerWeek,
    equipment: [...profile.equipment],
    dietaryPreferences: [...profile.dietaryPreferences],
    allergies: [...profile.allergies],
    limitations: profile.limitations ?? '',
  };
}

/**
 * Switches units, converting what was typed. Values that don't parse are left as typed so the
 * person can still see and fix them.
 */
export function convertDraftUnits(draft: DetailsDraft, next: UnitSystem): DetailsDraft {
  if (draft.unitSystem === next) return draft;
  const height = parseHeight(draft.height, draft.unitSystem);
  const weight = parseWeight(draft.weight, draft.unitSystem);
  return {
    ...draft,
    unitSystem: next,
    height: height.value !== null ? heightToFields(height.value) : height.error ? draft.height : heightToFields(null),
    weight: weight.value !== null ? weightToField(weight.value, next) : weight.error ? draft.weight : '',
  };
}

export interface ValidatedDetails {
  patch: ProfilePatch;
  /** Weight in kg to record for today, or null when not entered. */
  weightKg: number | null;
}

export function validateDraft(draft: DetailsDraft, today: DayKey): { errors: DetailsErrors; value: ValidatedDetails | null } {
  const errors: DetailsErrors = {};
  const birth = parseBirthDate(draft.birth, today);
  const height = parseHeight(draft.height, draft.unitSystem);
  const weight = parseWeight(draft.weight, draft.unitSystem);
  if (birth.error) errors.birth = birth.error;
  if (height.error) errors.height = height.error;
  if (weight.error) errors.weight = weight.error;
  const limitations = draft.limitations.trim();
  if (limitations.length > LIMITATIONS_MAX) errors.limitations = 'Use 1,000 characters or fewer.';
  if (Object.keys(errors).length > 0) return { errors, value: null };

  const days = draft.trainingDaysPerWeek;
  return {
    errors,
    value: {
      patch: {
        unitSystem: draft.unitSystem,
        dateOfBirth: birth.value,
        sex: draft.sex,
        heightCm: height.value,
        activityLevel: draft.activityLevel,
        experienceLevel: draft.experienceLevel,
        trainingDaysPerWeek: days !== null && Number.isInteger(days) && days >= 1 && days <= 7 ? days : null,
        equipment: unique(draft.equipment),
        dietaryPreferences: unique(draft.dietaryPreferences),
        allergies: unique(draft.allergies),
        limitations: limitations === '' ? null : limitations,
      },
      weightKg: weight.value,
    },
  };
}

/** True when the weight typed differs from the latest recorded one by at least 0.05 kg. */
export function weightChanged(weightKg: number | null, latestKg: number | null): boolean {
  if (weightKg === null) return false;
  // The small allowance absorbs floating-point error (80.05 − 80 is 0.04999… in binary).
  return latestKg === null || Math.abs(weightKg - latestKg) >= 0.05 - 1e-9;
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}
