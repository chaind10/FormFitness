import type { Equipment, ExperienceLevel } from '@/features/profile/types';

export const MUSCLES = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'triceps',
  'biceps',
  'forearms',
  'upper_back',
  'lats',
  'traps',
  'lower_back',
  'abs',
  'obliques',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABELS: Record<Muscle, string> = {
  chest: 'Chest',
  front_delts: 'Front shoulders',
  side_delts: 'Side shoulders',
  rear_delts: 'Rear shoulders',
  triceps: 'Triceps',
  biceps: 'Biceps',
  forearms: 'Forearms',
  upper_back: 'Upper back',
  lats: 'Lats',
  traps: 'Traps',
  lower_back: 'Lower back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quadriceps',
  hamstrings: 'Hamstrings',
  adductors: 'Inner thighs',
  abductors: 'Outer hips',
  calves: 'Calves',
};

export const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'core', 'legs'] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MUSCLE_GROUP_OF: Record<Muscle, MuscleGroup> = {
  chest: 'chest',
  front_delts: 'shoulders',
  side_delts: 'shoulders',
  rear_delts: 'shoulders',
  triceps: 'arms',
  biceps: 'arms',
  forearms: 'arms',
  upper_back: 'back',
  lats: 'back',
  traps: 'back',
  lower_back: 'back',
  abs: 'core',
  obliques: 'core',
  glutes: 'legs',
  quads: 'legs',
  hamstrings: 'legs',
  adductors: 'legs',
  abductors: 'legs',
  calves: 'legs',
};

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  arms: 'Arms',
  core: 'Core',
  legs: 'Legs',
};

export const MOVEMENT_PATTERNS = [
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'squat',
  'hinge',
  'lunge',
  'carry',
  'core',
  'isolation',
  'cardio',
] as const;
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

export const MOVEMENT_PATTERN_LABELS: Record<MovementPattern, string> = {
  horizontal_push: 'Horizontal push',
  vertical_push: 'Vertical push',
  horizontal_pull: 'Horizontal pull',
  vertical_pull: 'Vertical pull',
  squat: 'Squat',
  hinge: 'Hip hinge',
  lunge: 'Lunge',
  carry: 'Carry',
  core: 'Core',
  isolation: 'Isolation',
  cardio: 'Cardio',
};

export const EXERCISE_CATEGORIES = ['strength', 'cardio'] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

/**
 * How sets of an exercise are measured.
 * - weight_reps: external load × repetitions (barbell, dumbbell, machine)
 * - bodyweight_reps: repetitions only, body weight is the load
 * - weighted_bodyweight: body weight plus added load (weighted pull-up)
 * - assisted_bodyweight: body weight minus assistance (assisted pull-up machine)
 * - duration: time only (plank)
 * - weight_duration: load × time (farmer's carry)
 * - distance_duration: distance and time (running, rowing); either may be omitted
 */
export const TRACKING_TYPES = [
  'weight_reps',
  'bodyweight_reps',
  'weighted_bodyweight',
  'assisted_bodyweight',
  'duration',
  'weight_duration',
  'distance_duration',
] as const;
export type TrackingType = (typeof TRACKING_TYPES)[number];

export const TRACKING_TYPE_LABELS: Record<TrackingType, { title: string; example: string }> = {
  weight_reps: { title: 'Weight and reps', example: 'Bench press, curls' },
  bodyweight_reps: { title: 'Reps only', example: 'Push-ups, air squats' },
  weighted_bodyweight: { title: 'Added weight and reps', example: 'Weighted pull-ups' },
  assisted_bodyweight: { title: 'Assistance and reps', example: 'Assisted dips' },
  duration: { title: 'Time', example: 'Plank, wall sit' },
  weight_duration: { title: 'Weight and time', example: "Farmer's carry" },
  distance_duration: { title: 'Distance and time', example: 'Running, rowing' },
};

export interface ExerciseMedia {
  startImage?: string;
  endImage?: string;
  /** Looping demonstration (mp4/webp/gif). */
  animation?: string;
  attribution: string;
  license: string;
  /** Asset must be reviewed by a qualified professional before release. */
  reviewedAt?: string;
}

export interface Exercise {
  /** Stable id: a slug for catalog exercises, a UUID for custom exercises. */
  id: string;
  name: string;
  aliases: string[];
  description: string;
  instructions: string[];
  startPosition: string;
  endPosition: string;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  equipment: Equipment[];
  difficulty: ExperienceLevel;
  movementPattern: MovementPattern;
  category: ExerciseCategory;
  trackingType: TrackingType;
  commonMistakes: string[];
  safetyNotes: string[];
  media: ExerciseMedia | null;
  isCustom: boolean;
  /** Source of the written content. */
  source: string;
}

/** The subset of an exercise copied into routines and sessions so history stays stable. */
export interface ExerciseSnapshot {
  id: string;
  name: string;
  trackingType: TrackingType;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  movementPattern: MovementPattern;
  category: ExerciseCategory;
}

export function toExerciseSnapshot(e: Exercise): ExerciseSnapshot {
  return {
    id: e.id,
    name: e.name,
    trackingType: e.trackingType,
    primaryMuscles: [...e.primaryMuscles],
    secondaryMuscles: [...e.secondaryMuscles],
    movementPattern: e.movementPattern,
    category: e.category,
  };
}

export interface ExerciseFavorite {
  id: string;
  exerciseId: string;
  createdAt: string;
  updatedAt: string;
}
