import type { NutritionTargets } from '@/features/goals/logic/targets';
import type { GoalPace, PrimaryGoal } from '@/features/profile/types';
import type { DayKey } from '@/utils/dates';

/** Targets the user approved, effective from a calendar day until replaced by a later record. */
export interface StoredTargets extends NutritionTargets {
  id: string;
  effectiveFrom: DayKey;
  primaryGoal: PrimaryGoal;
  goalPace: GoalPace;
  approvedAt: string;
  createdAt: string;
  updatedAt: string;
}
