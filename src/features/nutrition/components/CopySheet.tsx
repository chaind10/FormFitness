import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { useCopyDay, useCopyMeal, useRemoveDiaryEntry } from '@/features/nutrition/hooks';
import { mealName } from '@/features/nutrition/logic/meals';
import type { MealSlot } from '@/features/profile/types';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { addDays, relativeDayLabel, type DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

export type CopySource = { kind: 'meal'; fromDay: DayKey; fromMeal: string; count: number } | { kind: 'day'; fromDay: DayKey; count: number };

export interface CopySheetProps {
  source: CopySource | null;
  slots: readonly MealSlot[];
  today: DayKey;
  onClose: () => void;
  /** Called after copying, with the day the foods went to. */
  onCopied?: (toDay: DayKey) => void;
}

/** The days offered as copy targets: around today, plus the source day for copying between meals. */
export function copyTargetDays(source: CopySource, today: DayKey): DayKey[] {
  const days = [addDays(today, -1), today, addDays(today, 1), addDays(today, 2)];
  if (source.kind === 'meal' && !days.includes(source.fromDay)) days.unshift(source.fromDay);
  return source.kind === 'day' ? days.filter((d) => d !== source.fromDay) : days;
}

export function CopySheet({ source, slots, today, onClose, onCopied }: CopySheetProps) {
  return (
    <Sheet
      visible={source !== null}
      onClose={onClose}
      title={source?.kind === 'day' ? 'Copy this day' : `Copy ${source ? mealName(slots, source.fromMeal) : ''}`}
      subtitle={source ? `${source.count} ${source.count === 1 ? 'food' : 'foods'} from ${relativeDayLabel(source.fromDay, today).toLowerCase()}` : undefined}
      testID="copy-sheet"
    >
      {source ? <CopyForm key={`${source.kind}-${source.fromDay}-${source.kind === 'meal' ? source.fromMeal : ''}`} source={source} slots={slots} today={today} onClose={onClose} onCopied={onCopied} /> : null}
    </Sheet>
  );
}

function CopyForm({ source, slots, today, onClose, onCopied }: Omit<CopySheetProps, 'source'> & { source: CopySource }) {
  const copyMeal = useCopyMeal();
  const copyDay = useCopyDay();
  const remove = useRemoveDiaryEntry();
  const toast = useToast();
  const days = copyTargetDays(source, today);
  const [toDay, setToDay] = useState<DayKey>(() => (days.includes(today) ? today : days[0]!));
  const [toMeal, setToMeal] = useState<string>(() => (source.kind === 'meal' && slots.some((s) => s.key === source.fromMeal) ? source.fromMeal : (slots[0]?.key ?? 'snacks')));
  const same = source.kind === 'meal' && toDay === source.fromDay && toMeal === source.fromMeal;
  const pending = copyMeal.isPending || copyDay.isPending;

  const confirm = async () => {
    if (same) return;
    try {
      const created =
        source.kind === 'meal'
          ? await copyMeal.mutateAsync({ fromDay: source.fromDay, fromMeal: source.fromMeal, toDay, toMeal })
          : await copyDay.mutateAsync({ fromDay: source.fromDay, toDay });
      haptics.success();
      onClose();
      onCopied?.(toDay);
      const where = source.kind === 'meal' ? `${relativeDayLabel(toDay, today).toLowerCase()}'s ${mealName(slots, toMeal).toLowerCase()}` : relativeDayLabel(toDay, today).toLowerCase();
      toast.show(`Copied ${created.length} ${created.length === 1 ? 'food' : 'foods'} to ${where}.`, {
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () =>
          void Promise.all(created.map((e) => remove.mutateAsync(e.id))).catch(() => toast.show('Could not undo every copy. Remove them from the diary.', { tone: 'error' })),
      });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not copy these foods.'), { tone: 'error' });
    }
  };

  return (
    <View style={styles.body}>
      <View style={styles.group}>
        <Text variant="supportingStrong" color="textSecondary">
          To which day?
        </Text>
        <ChipGroup accessibilityLabel="Day" options={days.map((d) => ({ value: d, label: relativeDayLabel(d, today) }))} value={toDay} onChange={setToDay} testID="copy-day" />
      </View>
      {source.kind === 'meal' ? (
        <View style={styles.group}>
          <Text variant="supportingStrong" color="textSecondary">
            To which meal?
          </Text>
          <ChipGroup accessibilityLabel="Meal" options={slots.map((s) => ({ value: s.key, label: s.name }))} value={toMeal} onChange={setToMeal} testID="copy-meal" />
        </View>
      ) : (
        <Text variant="supporting" color="textSecondary">
          Foods keep their meals. Anything already logged on that day stays.
        </Text>
      )}
      {same ? (
        <Text variant="supporting" color="danger">
          Choose a different day or meal.
        </Text>
      ) : null}
      <Button label="Copy" fullWidth onPress={() => void confirm()} disabled={same} loading={pending} testID="copy-confirm" />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.lg },
  group: { gap: SPACING.xs },
});
