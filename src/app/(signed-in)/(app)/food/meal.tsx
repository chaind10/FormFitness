import { router, useLocalSearchParams } from 'expo-router';
import { Copy, MoreHorizontal, Plus, Trash2, Utensils } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { useToast } from '@/components/ui/Toast';
import { CopySheet, type CopySource } from '@/features/nutrition/components/CopySheet';
import { EntryRow } from '@/features/nutrition/components/EntryRow';
import { EntrySheet } from '@/features/nutrition/components/EntrySheet';
import { mealSummary } from '@/features/nutrition/components/MealCard';
import { MacroSummary } from '@/features/nutrition/components/NutritionFacts';
import { parseDiaryDay, parseMealParam } from '@/features/nutrition/diary-target';
import { handOffSnapshot } from '@/features/nutrition/food-picker';
import { useAddDiaryEntry, useDiaryDay, useRemoveDiaryEntry } from '@/features/nutrition/hooks';
import { mealName } from '@/features/nutrition/logic/meals';
import { sumNutrients } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import { useProfile } from '@/features/profile/hooks';
import { DEFAULT_MEAL_SLOTS } from '@/features/profile/types';
import { SPACING } from '@/theme/tokens';
import { formatDayMedium, relativeDayLabel, toDayKey } from '@/utils/dates';

const EMPTY: DiaryEntry[] = [];

/** One meal on one day: its foods with their totals, and the meal's actions. */
export default function MealScreen() {
  const params = useLocalSearchParams<{ meal?: string; day?: string }>();
  const today = toDayKey();
  const day = parseDiaryDay(params.day, today);
  const profile = useProfile();
  const slots = profile.data?.mealSlots.length ? profile.data.mealSlots : DEFAULT_MEAL_SLOTS;
  const mealKey = parseMealParam(params.meal, slots);
  const name = mealName(slots, mealKey);
  const hideCalories = profile.data?.privacy.hideCalories ?? false;
  const diary = useDiaryDay(day);
  const remove = useRemoveDiaryEntry();
  const add = useAddDiaryEntry();
  const dialog = useDialog();
  const toast = useToast();
  const [openEntry, setOpenEntry] = useState<DiaryEntry | null>(null);
  const [menu, setMenu] = useState(false);
  const [copySource, setCopySource] = useState<CopySource | null>(null);

  const entries = (diary.data ?? EMPTY).filter((e) => e.mealKey === mealKey);
  const totals = sumNutrients(entries.map((e) => e.nutrients));
  const summary = entries.length > 0 ? mealSummary(totals, hideCalories) : '';

  const addFood = () => router.push({ pathname: '/food/search', params: { meal: mealKey, day } });

  const viewFood = (entry: DiaryEntry) => {
    handOffSnapshot(entry.food);
    router.push({
      pathname: '/food/[id]',
      params: { id: entry.food.foodId, meal: entry.mealKey, day: entry.dayKey, serving: entry.food.servingId, qty: String(Math.round(entry.quantity * 1000) / 1000) },
    });
  };

  const clearMeal = async () => {
    const list = entries;
    if (list.length === 0) return;
    const ok = await dialog.confirm({
      title: `Clear ${name}?`,
      message: `${list.length} ${list.length === 1 ? 'food is' : 'foods are'} removed from this day. You can undo right after.`,
      confirmLabel: 'Clear meal',
      destructive: true,
    });
    if (!ok) return;
    try {
      await Promise.all(list.map((e) => remove.mutateAsync(e.id)));
      toast.show(`Cleared ${name}.`, {
        actionLabel: 'Undo',
        onAction: () =>
          void Promise.all(list.map((e) => add.mutateAsync({ dayKey: e.dayKey, mealKey: e.mealKey, food: e.food, quantity: e.quantity }))).catch(() =>
            toast.show('Could not restore every food.', { tone: 'error' }),
          ),
      });
    } catch {
      toast.show('Could not clear this meal.', { tone: 'error' });
    }
  };

  const actions: SheetAction[] = [
    { key: 'add', label: 'Add food', icon: Plus, onPress: addFood },
    {
      key: 'copy',
      label: 'Copy to another day or meal',
      icon: Copy,
      disabled: entries.length === 0,
      onPress: () => setCopySource({ kind: 'meal', fromDay: day, fromMeal: mealKey, count: entries.length }),
    },
    { key: 'clear', label: 'Clear meal', icon: Trash2, destructive: true, disabled: entries.length === 0, onPress: () => void clearMeal() },
  ];

  return (
    <Screen testID="meal-screen">
      <ScreenHeader
        title={`${name}.`}
        subtitle={[day === today ? 'Today' : formatDayMedium(day), summary].filter(Boolean).join(' · ')}
        back
        backLabel="Nutrition"
        right={<IconButton icon={MoreHorizontal} accessibilityLabel={`${name} options`} onPress={() => setMenu(true)} testID="meal-options" />}
      />

      {diary.isError ? (
        <ErrorState message="This meal could not be loaded." onRetry={() => void diary.refetch()} />
      ) : diary.isPending || profile.isPending ? (
        <View style={styles.stack}>
          <Skeleton height={150} radius={16} />
          <Skeleton height={72} radius={16} />
        </View>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={Utensils}
          title={`Nothing in ${name.toLowerCase()} yet`}
          message={`Search for a food, scan a barcode or add one you had before to ${relativeDayLabel(day, today).toLowerCase()}.`}
          actionLabel="Add food"
          onAction={addFood}
          testID="meal-empty"
        />
      ) : (
        <View style={styles.stack}>
          <Card>
            <MacroSummary nutrients={totals.totals} hideCalories={hideCalories} testID="meal-totals" />
          </Card>
          <View style={styles.list}>
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} hideCalories={hideCalories} onPress={setOpenEntry} />
            ))}
          </View>
          <Button label="Add food" icon={Plus} fullWidth onPress={addFood} testID="meal-add-food" />
        </View>
      )}

      <EntrySheet entry={openEntry} slots={slots} hideCalories={hideCalories} onClose={() => setOpenEntry(null)} onViewFood={viewFood} />
      <ActionSheet visible={menu} onClose={() => setMenu(false)} title={name} subtitle={formatDayMedium(day)} actions={actions} testID="meal-menu" />
      <CopySheet source={copySource} slots={slots} today={today} onClose={() => setCopySource(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  list: { gap: SPACING.xs },
});
