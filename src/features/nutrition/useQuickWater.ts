import { useAddWater, useRemoveWater } from '@/features/nutrition/hooks';
import { useToast } from '@/components/ui/Toast';
import { haptics } from '@/services/haptics';
import type { DayKey } from '@/utils/dates';
import { flOzToMl, formatVolume, type UnitSystem } from '@/utils/units';
import { friendlyError } from '@/utils/errors';

/** One-tap water amounts in the person's units (250 ml, or 8 fl oz). */
export function quickWaterAmounts(system: UnitSystem): number[] {
  return system === 'imperial' ? [8, 12, 16].map((oz) => Math.round(flOzToMl(oz))) : [250, 330, 500];
}

/** Logs water with a confirmation that can be undone. */
export function useQuickWater(day: DayKey, unitSystem: UnitSystem) {
  const add = useAddWater();
  const remove = useRemoveWater();
  const toast = useToast();
  return {
    pending: add.isPending,
    async log(amountMl: number) {
      try {
        const entry = await add.mutateAsync({ day, amountMl });
        haptics.success();
        toast.show(`Added ${formatVolume(amountMl, unitSystem)} of water`, {
          tone: 'success',
          actionLabel: 'Undo',
          onAction: () => void remove.mutateAsync(entry.id).catch(() => toast.show('Could not undo. Remove it from your diary instead.', { tone: 'error' })),
        });
      } catch (e) {
        toast.show(friendlyError(e, 'Could not add water.'), { tone: 'error' });
      }
    },
  };
}
