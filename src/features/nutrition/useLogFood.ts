import type { FoodItem } from '@shared/food-model.ts';

import { useToast } from '@/components/ui/Toast';
import { useAddDiaryEntry, useRemoveDiaryEntry, useRememberFoods } from '@/features/nutrition/hooks';
import type { FoodSnapshot } from '@/features/nutrition/types';
import { haptics } from '@/services/haptics';
import type { DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

export interface LogFoodParams {
  food: FoodSnapshot;
  quantity: number;
  dayKey: DayKey;
  mealKey: string;
  /** Meal name for the confirmation, such as "Breakfast". */
  mealLabel: string;
  /** The full food when it came from a provider, kept so it works offline later. */
  item?: FoodItem | null;
}

/** Adds a food to the diary and confirms it with an Undo. Resolves to whether it was added. */
export function useLogFood() {
  const add = useAddDiaryEntry();
  const remove = useRemoveDiaryEntry();
  const remember = useRememberFoods();
  const toast = useToast();
  return {
    pending: add.isPending,
    async log({ food, quantity, dayKey, mealKey, mealLabel, item }: LogFoodParams): Promise<boolean> {
      try {
        if (item && (item.source === 'usda' || item.source === 'off')) void remember([item]);
        const entry = await add.mutateAsync({ dayKey, mealKey, food, quantity });
        haptics.success();
        toast.show(`Added ${food.name} to ${mealLabel}.`, {
          tone: 'success',
          actionLabel: 'Undo',
          onAction: () =>
            void remove.mutateAsync(entry.id).catch(() => toast.show('Could not undo. Remove it from your diary instead.', { tone: 'error' })),
        });
        return true;
      } catch (e) {
        haptics.warning();
        toast.show(friendlyError(e, 'Could not add this food. Please try again.'), { tone: 'error' });
        return false;
      }
    },
  };
}
