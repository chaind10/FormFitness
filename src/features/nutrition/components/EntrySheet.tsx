import { Copy, ExternalLink, Minus, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { NumberField } from '@/components/ui/NumberField';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { formatQuantity } from '@/features/nutrition/components/FoodRow';
import { MACROS } from '@/features/nutrition/components/NutritionFacts';
import { useAddDiaryEntry, useDuplicateDiaryEntry, useRemoveDiaryEntry, useUpdateDiaryEntry } from '@/features/nutrition/hooks';
import { mealName } from '@/features/nutrition/logic/meals';
import { MAX_ENTRY_AMOUNT, scaleNutrients, validateQuantity } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import type { MealSlot } from '@/features/profile/types';
import { haptics } from '@/services/haptics';
import { SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';
import { formatNumber } from '@/utils/units';

export interface EntrySheetProps {
  entry: DiaryEntry | null;
  slots: readonly MealSlot[];
  hideCalories: boolean;
  onClose: () => void;
  onViewFood: (entry: DiaryEntry) => void;
}

/** Change the amount or meal of a logged food, duplicate it or remove it (with Undo). */
export function EntrySheet({ entry, slots, hideCalories, onClose, onViewFood }: EntrySheetProps) {
  return (
    <Sheet visible={entry !== null} onClose={onClose} title={entry?.food.name ?? ''} subtitle={entry?.food.brand ?? undefined} testID="entry-sheet">
      {entry ? <EntryEditor key={entry.id} entry={entry} slots={slots} hideCalories={hideCalories} onClose={onClose} onViewFood={onViewFood} /> : null}
    </Sheet>
  );
}

function EntryEditor({ entry, slots, hideCalories, onClose, onViewFood }: Omit<EntrySheetProps, 'entry'> & { entry: DiaryEntry }) {
  const update = useUpdateDiaryEntry();
  const remove = useRemoveDiaryEntry();
  const duplicate = useDuplicateDiaryEntry();
  const add = useAddDiaryEntry();
  const toast = useToast();
  const food = entry.food;
  // Weighed entries are edited as a total amount; serving-based ones as a number of servings.
  const byAmount = food.servingId === 'amount';
  const [quantity, setQuantity] = useState<number | null>(entry.quantity);
  const [amount, setAmount] = useState<number | null>(Math.round(entry.amount * 10) / 10);
  const [mealKey, setMealKey] = useState(entry.mealKey);

  const nextQuantity = byAmount ? (amount === null ? null : amount / food.servingAmount) : quantity;
  const problem = nextQuantity === null ? 'Enter an amount.' : validateQuantity(nextQuantity, food.servingAmount);
  const total = nextQuantity !== null && !problem ? nextQuantity * food.servingAmount : null;
  const preview = total !== null ? scaleNutrients(food.nutrientsPer100, total) : null;
  const changed = (nextQuantity !== null && Math.abs(nextQuantity - entry.quantity) > 1e-9) || mealKey !== entry.mealKey;
  const mealOptions = [...slots.map((s) => ({ value: s.key, label: s.name }))];
  if (!slots.some((s) => s.key === entry.mealKey)) mealOptions.push({ value: entry.mealKey, label: mealName(slots, entry.mealKey) });

  const step = (direction: 1 | -1) => {
    haptics.selection();
    const q = quantity ?? 0;
    const increment = q < 1 || (direction === -1 && q <= 1) ? 0.25 : q < 5 ? 0.5 : 1;
    setQuantity(Math.min(100, Math.max(0.25, Math.round((q + direction * increment) / increment) * increment)));
  };

  const save = async () => {
    if (problem || nextQuantity === null) return;
    try {
      await update.mutateAsync({ id: entry.id, patch: { quantity: Math.round(nextQuantity * 1e6) / 1e6, mealKey } });
      haptics.success();
      onClose();
      toast.show(mealKey !== entry.mealKey ? `Moved to ${mealName(slots, mealKey)}.` : 'Entry updated.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not update this entry.'), { tone: 'error' });
    }
  };

  const removeEntry = async () => {
    try {
      await remove.mutateAsync(entry.id);
      onClose();
      toast.show(`Removed ${food.name}.`, {
        actionLabel: 'Undo',
        onAction: () =>
          void add
            .mutateAsync({ dayKey: entry.dayKey, mealKey: entry.mealKey, food, quantity: entry.quantity })
            .catch(() => toast.show('Could not undo.', { tone: 'error' })),
      });
    } catch {
      toast.show('Could not remove this entry.', { tone: 'error' });
    }
  };

  const duplicateEntry = async () => {
    try {
      const copy = await duplicate.mutateAsync(entry.id);
      onClose();
      toast.show(`Added another ${food.name}.`, {
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () => void remove.mutateAsync(copy.id).catch(() => toast.show('Could not undo.', { tone: 'error' })),
      });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not duplicate this entry.'), { tone: 'error' });
    }
  };

  return (
    <View style={styles.body}>
      {byAmount ? (
        <View style={styles.row}>
          <Text variant="bodyStrong" style={styles.flex}>
            Amount
          </Text>
          <NumberField
            value={amount}
            onChange={setAmount}
            decimals={1}
            max={MAX_ENTRY_AMOUNT}
            accessibilityLabel={`Amount in ${food.baseUnit}`}
            invalid={Boolean(problem)}
            style={styles.amount}
            testID="entry-amount"
          />
          <Text variant="body">{food.baseUnit}</Text>
        </View>
      ) : (
        <>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Servings</Text>
              <Text variant="meta" color="textSecondary">
                {food.servingLabel}
              </Text>
            </View>
            <IconButton icon={Minus} variant="tonal" accessibilityLabel="Fewer servings" onPress={() => step(-1)} disabled={(quantity ?? 0) <= 0.25} testID="entry-minus" />
            <NumberField value={quantity} onChange={setQuantity} decimals={2} max={100} accessibilityLabel="Number of servings" invalid={Boolean(problem)} style={styles.quantity} testID="entry-quantity" />
            <IconButton icon={Plus} variant="tonal" accessibilityLabel="More servings" onPress={() => step(1)} disabled={(quantity ?? 0) >= 100} testID="entry-plus" />
          </View>
        </>
      )}

      {problem ? (
        <Text variant="supporting" color="danger" accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : preview ? (
        <Text variant="supporting" color="textSecondary" testID="entry-preview">
          {[
            byAmount ? null : `${formatQuantity(nextQuantity ?? 0)} × ${food.servingLabel} = ${formatNumber(total ?? 0, 1)} ${food.baseUnit}`,
            hideCalories ? null : preview.energy_kcal === undefined ? 'calories not listed' : `${formatNumber(preview.energy_kcal)} kcal`,
            ...MACROS.map((m) => (preview[m.key] === undefined ? null : `${formatNumber(preview[m.key]!, 1)} g ${m.label.toLowerCase()}`)),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}

      <View style={styles.group}>
        <Text variant="supportingStrong" color="textSecondary">
          Meal
        </Text>
        <ChipGroup accessibilityLabel="Meal" options={mealOptions} value={mealKey} onChange={setMealKey} testID="entry-meal" />
      </View>

      <Button label="Save changes" fullWidth onPress={() => void save()} disabled={!changed || Boolean(problem)} loading={update.isPending} testID="entry-save" />
      <View style={styles.actions}>
        <Button label="Duplicate" icon={Copy} variant="secondary" size="compact" onPress={() => void duplicateEntry()} style={styles.flex} testID="entry-duplicate" />
        <Button
          label="View food"
          icon={ExternalLink}
          variant="secondary"
          size="compact"
          onPress={() => {
            onClose();
            onViewFood(entry);
          }}
          style={styles.flex}
          testID="entry-view"
        />
      </View>
      <Button label="Remove from diary" icon={Trash2} variant="ghost" onPress={() => void removeEntry()} style={styles.center} testID="entry-remove" />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  quantity: { minWidth: 72 },
  amount: { minWidth: 96 },
  group: { gap: SPACING.xs },
  actions: { flexDirection: 'row', gap: SPACING.sm },
  center: { alignSelf: 'center' },
});
