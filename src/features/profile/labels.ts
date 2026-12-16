import type { Allergen, DietaryPreference, Equipment, ExperienceLevel, GoalPace, PrimaryGoal, Sex } from '@/features/profile/types';

export const GOAL_LABELS: Record<PrimaryGoal, { title: string; description: string }> = {
  build_muscle: { title: 'Build muscle', description: 'Get stronger and add lean muscle.' },
  lose_fat: { title: 'Lose fat', description: 'Lose weight gradually while keeping your strength.' },
  maintain: { title: 'Maintain my weight', description: 'Stay where you are and feel your best.' },
  improve_fitness: { title: 'Improve fitness', description: 'Build energy, endurance and healthy habits.' },
  unsure: { title: "I'm not sure yet", description: "We'll start with balanced targets you can adjust anytime." },
};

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
