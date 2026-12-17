import type { Allergen, DietaryPreference, Equipment, ExperienceLevel, GoalPace, PrimaryGoal, Sex } from '@/features/profile/types';

export const GOAL_LABELS: Record<PrimaryGoal, { title: string; description: string }> = {
  build_muscle: { title: 'Build muscle', description: 'Get stronger and build muscle over time.' },
  lose_fat: { title: 'Lose fat', description: 'Work toward gradual, sustainable fat loss.' },
  maintain: { title: 'Maintain my weight', description: 'Build healthy habits and stay consistent.' },
  improve_fitness: { title: 'Improve fitness', description: 'Move more and build stamina.' },
  unsure: { title: "I'm not sure yet", description: "We'll start with balanced targets you can adjust anytime." },
};

/** The goal as the short tag shown under screen titles ("Lean bulk"), as in the designs. */
export const GOAL_TAGS: Record<PrimaryGoal, string | null> = {
  build_muscle: 'Lean bulk',
  lose_fat: 'Fat loss',
  maintain: 'Maintenance',
  improve_fitness: 'Fitness',
  unsure: null,
};

/**
 * The goal tag for a person, or null. It talks about body composition, so it stays hidden for
 * anyone under 18 and for anyone who hides calories or weight.
 */
export function goalTag(goal: PrimaryGoal | null | undefined, options: { isMinor: boolean; hideCalories: boolean; hideWeight: boolean }): string | null {
  if (!goal || options.isMinor || options.hideCalories || options.hideWeight) return null;
  return GOAL_TAGS[goal];
}

export const PACE_LABELS: Record<GoalPace, { title: string; description: string }> = {
  gentle: { title: 'Gentle', description: 'Slower change that is easier to sustain.' },
  moderate: { title: 'Steady', description: 'A little faster, still sustainable for most people.' },
};

export const SEX_LABELS: Record<Sex, string> = {
  male: 'Male',
  female: 'Female',
  unspecified: 'Prefer not to say',
};

export const EXPERIENCE_LABELS: Record<ExperienceLevel, { title: string; description: string }> = {
  beginner: { title: 'New to training', description: 'Less than 6 months of regular workouts.' },
  intermediate: { title: 'Some experience', description: '6 months to 2 years of regular training.' },
  advanced: { title: 'Experienced', description: 'More than 2 years of consistent training.' },
};

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebells',
  machine: 'Machines',
  cable: 'Cables',
  bodyweight: 'Body weight',
  band: 'Resistance bands',
  bench: 'Bench',
  pull_up_bar: 'Pull-up bar',
  ez_bar: 'EZ bar',
  smith_machine: 'Smith machine',
  cardio_machine: 'Cardio machines',
};

export const DIET_LABELS: Record<DietaryPreference, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
  halal: 'Halal',
  kosher: 'Kosher',
  gluten_free: 'Gluten-free',
  dairy_free: 'Dairy-free',
  low_carb: 'Lower carb',
};

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  peanuts: 'Peanuts',
  tree_nuts: 'Tree nuts',
  milk: 'Milk',
  eggs: 'Eggs',
  fish: 'Fish',
  shellfish: 'Shellfish',
  soy: 'Soy',
  wheat: 'Wheat',
  sesame: 'Sesame',
};

export function options<K extends string>(labels: Record<K, string>): { value: K; label: string }[] {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}
