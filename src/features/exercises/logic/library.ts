import type { Exercise, ExerciseCategory, Muscle, MuscleGroup, MovementPattern } from '@/features/exercises/types';
import { MUSCLE_GROUP_OF, MUSCLE_LABELS } from '@/features/exercises/types';
import type { Equipment, ExperienceLevel } from '@/features/profile/types';

export interface ExerciseFilter {
  query?: string;
  muscleGroup?: MuscleGroup | null;
  muscle?: Muscle | null;
  equipment?: Equipment | null;
  difficulty?: ExperienceLevel | null;
  category?: ExerciseCategory | null;
  pattern?: MovementPattern | null;
  favoriteIds?: ReadonlySet<string> | null;
}

/** Lowercase, accent-free, alphanumeric-only form used for forgiving matching ("pushup" = "Push-Up"). */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function tokens(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Relevance score for a query; 0 means no match. */
export function scoreExercise(exercise: Exercise, query: string): number {
  const q = normalizeSearchText(query);
  if (!q) return 1;
  const name = normalizeSearchText(exercise.name);
  if (name === q) return 100;
  if (name.startsWith(q)) return 80;
  if (exercise.aliases.some((a) => normalizeSearchText(a) === q)) return 75;
  if (name.includes(q)) return 60;
  if (exercise.aliases.some((a) => normalizeSearchText(a).includes(q))) return 50;

  const queryTokens = tokens(query);
  const haystack = [
    exercise.name,
    ...exercise.aliases,
    ...exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m]),
    ...exercise.primaryMuscles.map((m) => MUSCLE_GROUP_OF[m]),
    ...exercise.equipment,
  ]
    .map(normalizeSearchText)
    .join(' ');
  if (queryTokens.length > 0 && queryTokens.every((t) => haystack.includes(t))) return 30;
  return 0;
}

export function filterExercises(exercises: readonly Exercise[], filter: ExerciseFilter): Exercise[] {
  const query = filter.query?.trim().slice(0, 80) ?? '';
  const scored: Array<{ exercise: Exercise; score: number }> = [];
  for (const exercise of exercises) {
    if (filter.category && exercise.category !== filter.category) continue;
    if (filter.difficulty && exercise.difficulty !== filter.difficulty) continue;
    if (filter.pattern && exercise.movementPattern !== filter.pattern) continue;
    if (filter.equipment && !exercise.equipment.includes(filter.equipment)) continue;
    if (filter.muscle && !exercise.primaryMuscles.includes(filter.muscle)) continue;
    if (filter.muscleGroup && !exercise.primaryMuscles.some((m) => MUSCLE_GROUP_OF[m] === filter.muscleGroup)) continue;
    if (filter.favoriteIds && !filter.favoriteIds.has(exercise.id)) continue;
    const score = scoreExercise(exercise, query);
    if (score > 0) scored.push({ exercise, score });
  }
  scored.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name));
  return scored.map((s) => s.exercise);
}

/**
 * Suggests substitutes that train the same muscles with a similar movement, preferring exercises
 * the user can do with their equipment.
 */
export function findAlternatives(
  exercise: Exercise,
  exercises: readonly Exercise[],
  options: { availableEquipment?: readonly Equipment[]; limit?: number } = {},
): Exercise[] {
  const limit = options.limit ?? 5;
  const available = options.availableEquipment && options.availableEquipment.length > 0 ? new Set(options.availableEquipment) : null;
  const results: Array<{ e: Exercise; score: number }> = [];
  for (const candidate of exercises) {
    if (candidate.id === exercise.id || candidate.category !== exercise.category) continue;
    const sharedPrimary = candidate.primaryMuscles.filter((m) => exercise.primaryMuscles.includes(m)).length;
    if (sharedPrimary === 0) continue;
    let score = sharedPrimary * 3;
    if (candidate.movementPattern === exercise.movementPattern) score += 2;
    score += candidate.secondaryMuscles.filter((m) => exercise.secondaryMuscles.includes(m)).length * 0.5;
    if (available) {
      const usable = candidate.equipment.every((eq) => eq === 'bodyweight' || available.has(eq));
      if (!usable) continue;
    }
    results.push({ e: candidate, score });
  }
  results.sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name));
  return results.slice(0, limit).map((r) => r.e);
}
