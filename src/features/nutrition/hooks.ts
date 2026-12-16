import type { FoodItem } from '@shared/food-model.ts';
import { useQuery } from '@tanstack/react-query';

import type { DiaryEntryInput, RecipeDraft } from '@/features/nutrition/repository';
import type { CustomFoodInput } from '@/features/nutrition/schemas';
import type { FoodSnapshot } from '@/features/nutrition/types';
import { useData } from '@/services/data/DataProvider';
import { useRepoMutation } from '@/services/data/mutation';
import type { DayKey } from '@/utils/dates';

export function useDiaryDay(day: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['diary_entries', 'day', day], queryFn: () => repos.nutrition.diary.listDay(day) });
}

export function useDiaryTotals(from: DayKey, to: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['diary_entries', 'totals', from, to], queryFn: () => repos.nutrition.diary.dailyTotals(from, to) });
}

export function useDiarySummaries(from: DayKey, to: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['diary_entries', 'summaries', from, to], queryFn: () => repos.nutrition.diary.dailySummaries(from, to) });
}

export function useRecentFoods() {
  const { repos } = useData();
  return useQuery({ queryKey: ['diary_entries', 'recent'], queryFn: () => repos.nutrition.diary.recentFoods() });
}

export function useAddDiaryEntry() {
  return useRepoMutation((repos, input: DiaryEntryInput) => repos.nutrition.diary.add(input), ['diary_entries']);
}

export function useUpdateDiaryEntry() {
  return useRepoMutation(
    (repos, v: { id: string; patch: { quantity?: number; mealKey?: string; dayKey?: DayKey } }) => repos.nutrition.diary.update(v.id, v.patch),
    ['diary_entries'],
  );
}

export function useRemoveDiaryEntry() {
  return useRepoMutation((repos, id: string) => repos.nutrition.diary.remove(id), ['diary_entries']);
}

export function useDuplicateDiaryEntry() {
  return useRepoMutation((repos, id: string) => repos.nutrition.diary.duplicate(id), ['diary_entries']);
}

export function useCopyMeal() {
  return useRepoMutation(
    (repos, v: { fromDay: DayKey; fromMeal: string; toDay: DayKey; toMeal: string }) => repos.nutrition.diary.copyMeal(v),
    ['diary_entries'],
  );
}

export function useCopyDay() {
  return useRepoMutation((repos, v: { fromDay: DayKey; toDay: DayKey }) => repos.nutrition.diary.copyDay(v.fromDay, v.toDay), ['diary_entries']);
}

export function useWaterDay(day: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['water_logs', 'day', day], queryFn: () => repos.nutrition.water.listDay(day) });
}

export function useWaterTotals(from: DayKey, to: DayKey) {
  const { repos } = useData();
  return useQuery({ queryKey: ['water_logs', 'totals', from, to], queryFn: () => repos.nutrition.water.dailyTotals(from, to) });
}

export function useAddWater() {
  return useRepoMutation((repos, v: { day: DayKey; amountMl: number }) => repos.nutrition.water.add(v.day, v.amountMl), ['water_logs']);
}

export function useRemoveWater() {
  return useRepoMutation((repos, id: string) => repos.nutrition.water.remove(id), ['water_logs']);
}

export function useCustomFoods(search?: string) {
  const { repos } = useData();
  return useQuery({ queryKey: ['custom_foods', 'list', search ?? ''], queryFn: () => repos.nutrition.customFoods.list(search) });
}

export function useCustomFood(id: string | undefined) {
  const { repos } = useData();
  return useQuery({
    queryKey: ['custom_foods', 'one', id],
    queryFn: () => (id ? repos.nutrition.customFoods.get(id) : null),
    enabled: Boolean(id),
  });
}

export function useSaveCustomFood() {
  return useRepoMutation((repos, v: { input: CustomFoodInput; id?: string }) => repos.nutrition.customFoods.save(v.input, v.id), ['custom_foods']);
}

export function useRemoveCustomFood() {
  return useRepoMutation((repos, id: string) => repos.nutrition.customFoods.remove(id), ['custom_foods']);
}

export function useFoodFavorites() {
  const { repos } = useData();
  return useQuery({ queryKey: ['food_favorites'], queryFn: () => repos.nutrition.favorites.list() });
}

export function useSetFoodFavorite() {
  return useRepoMutation((repos, v: { food: FoodSnapshot; favorite: boolean }) => repos.nutrition.favorites.set(v.food, v.favorite), ['food_favorites']);
}

export function useRecipes() {
  const { repos } = useData();
  return useQuery({ queryKey: ['recipes', 'list'], queryFn: () => repos.nutrition.recipes.list() });
}

export function useRecipe(id: string | undefined) {
  const { repos } = useData();
  return useQuery({ queryKey: ['recipes', 'one', id], queryFn: () => (id ? repos.nutrition.recipes.get(id) : null), enabled: Boolean(id) });
}

export function useSaveRecipe() {
  return useRepoMutation((repos, v: { draft: RecipeDraft; id?: string }) => repos.nutrition.recipes.save(v.draft, v.id), ['recipes']);
}

export function useRemoveRecipe() {
  return useRepoMutation((repos, id: string) => repos.nutrition.recipes.remove(id), ['recipes']);
}

/** Remembers foods seen in search so their details work offline later. Not synced. */
export function useRememberFoods() {
  const { repos } = useData();
  return (items: readonly FoodItem[]) => repos.nutrition.foodCache.remember(items).catch(() => undefined);
}
