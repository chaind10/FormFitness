/**
 * Turns a food id from a route ("bundled:…", "custom:…", "recipe:…", "usda:…", "off:…") into a
 * FoodItem. Ids from links are never trusted: anything that doesn't match a known shape is
 * "not found", and provider data is re-validated even when it comes from the local cache.
 */
import type { FoodItem } from '@shared/food-model.ts';
import { useQuery } from '@tanstack/react-query';

import { foodDetails, referenceFood, sanitizeFoodItem, type RemoteStatus } from '@/features/nutrition/food-search';
import { recipeAsFood } from '@/features/nutrition/logic/nutrients';
import { customFoodToItem } from '@/features/nutrition/repository';
import { useData, type Repositories } from '@/services/data/DataProvider';

export const FOOD_ID_RE = /^(usda|off|custom|recipe|bundled):[A-Za-z0-9._-]{1,64}$/;

export interface ResolvedFood {
  item: FoodItem | null;
  /** Where provider data came from; "cache" means it may be out of date. */
  origin: 'local' | 'remote' | 'cache' | 'none';
  status: RemoteStatus;
}

export async function resolveFood(repos: Repositories, id: string): Promise<ResolvedFood> {
  if (!FOOD_ID_RE.test(id)) return { item: null, origin: 'none', status: 'not_found' };
  const [source, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  switch (source) {
    case 'bundled':
      return { item: referenceFood(id), origin: 'local', status: 'local' };
    case 'custom': {
      const record = await repos.nutrition.customFoods.get(rest);
      return { item: record ? customFoodToItem(record) : null, origin: 'local', status: 'local' };
    }
    case 'recipe': {
      const recipe = await repos.nutrition.recipes.get(rest);
      if (!recipe) return { item: null, origin: 'local', status: 'local' };
      try {
        return { item: recipeAsFood(recipe), origin: 'local', status: 'local' };
      } catch {
        return { item: null, origin: 'local', status: 'local' };
      }
    }
    default: {
      const cachedRaw = await repos.nutrition.foodCache.get(id);
      const cached = cachedRaw ? sanitizeFoodItem(cachedRaw) : null;
      const remote = await foodDetails(id);
      if (remote.item) {
        void repos.nutrition.foodCache.remember([remote.item]).catch(() => undefined);
        return { item: remote.item, origin: 'remote', status: 'ok' };
      }
      return cached ? { item: cached, origin: 'cache', status: remote.status } : { item: null, origin: 'none', status: remote.status };
    }
  }
}

function tableFor(id: string): string {
  if (id.startsWith('custom:')) return 'custom_foods';
  if (id.startsWith('recipe:')) return 'recipes';
  return 'food_items';
}

export function useFoodItem(id: string | undefined) {
  const { repos } = useData();
  return useQuery({
    queryKey: [tableFor(id ?? ''), 'resolve', id],
    queryFn: () => (id ? resolveFood(repos, id) : Promise.resolve<ResolvedFood>({ item: null, origin: 'none', status: 'not_found' })),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
}
