import { useQuery } from '@tanstack/react-query';

import type { CustomExerciseInput } from '@/features/exercises/schemas';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';

/** Catalog plus the person's custom exercises. */
export function useExercises() {
  const { repos } = useData();
  return useQuery({ queryKey: ['exercises', 'all'], queryFn: () => repos.exercises.all() });
}

export function useExercise(id: string | undefined) {
  const { repos } = useData();
  return useQuery({ queryKey: ['exercises', 'one', id], queryFn: () => (id ? repos.exercises.get(id) : null), enabled: Boolean(id) });
}

export function useExerciseDetail(id: string | undefined) {
  const { repos } = useData();
  return useQuery({ queryKey: ['exercises', 'detail', id], queryFn: () => (id ? repos.exercises.getDetail(id) : null), enabled: Boolean(id) });
}

export function useFavoriteExerciseIds() {
  const { repos } = useData();
  return useQuery({ queryKey: ['exercise_favorites'], queryFn: () => repos.exercises.favoriteIds() });
}

export function useSetExerciseFavorite() {
  return useRepoMutation((repos, v: { exerciseId: string; favorite: boolean }) => repos.exercises.setFavorite(v.exerciseId, v.favorite), [
    'exercise_favorites',
  ]);
}

export function useSaveCustomExercise() {
  return useRepoMutation((repos, v: { input: CustomExerciseInput; id?: string }) => repos.exercises.saveCustom(v.input, v.id), ['exercises']);
}

export function useRemoveCustomExercise() {
  return useRepoMutation((repos, id: string) => repos.exercises.removeCustom(id), ['exercises']);
}
