import { estimateTargets, type TargetEstimate } from '@/features/goals/logic/targets';
import type { GoalPace, Profile } from '@/features/profile/types';
import { ageOn, type DayKey } from '@/utils/dates';

/** Goals where a pace choice changes the calorie target. */
export function goalHasPace(goal: Profile['primaryGoal']): boolean {
  return goal === 'lose_fat' || goal === 'build_muscle';
}

/** Builds the estimate for a profile. Returns null for an unsupported age (under 13). */
export function estimateForProfile(profile: Profile, weightKg: number | null, pace: GoalPace, today: DayKey): TargetEstimate | null {
  const ageYears = profile.dateOfBirth ? ageOn(profile.dateOfBirth, today) : null;
  try {
    return estimateTargets({
      ageYears,
      sex: profile.sex,
      heightCm: profile.heightCm,
      weightKg,
      activityLevel: profile.activityLevel,
      experienceLevel: profile.experienceLevel,
      goal: profile.primaryGoal ?? 'unsure',
      pace,
      preferredTrainingDays: profile.trainingDaysPerWeek,
    });
  } catch {
    return null;
  }
}
