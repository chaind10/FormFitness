import { router, useLocalSearchParams } from 'expo-router';
import { ChefHat, ChevronLeft, ChevronRight, ClipboardCopy, Copy, MoreHorizontal, PencilLine, Plus, ScanBarcode, Utensils } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { ErrorState, Skeleton } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { TabHeader } from '@/features/app-shell/TabHeader';
import { useActiveTargets } from '@/features/goals/hooks';
import { isMinorAge } from '@/features/goals/logic/targets';
import { CopySheet, type CopySource } from '@/features/nutrition/components/CopySheet';
import { DaySummaryCard } from '@/features/nutrition/components/DaySummaryCard';
import { MealCard } from '@/features/nutrition/components/MealCard';
import { WaterCard } from '@/features/nutrition/components/WaterCard';
import { MAX_FUTURE_DIARY_DAYS, MAX_PAST_DIARY_DAYS, parseDiaryDay } from '@/features/nutrition/diary-target';
import { useCopyDay, useDiaryDay, useRemoveDiaryEntry, useWaterDay } from '@/features/nutrition/hooks';
import { mealForTime, mealName } from '@/features/nutrition/logic/meals';
import { summarizeDay } from '@/features/nutrition/logic/nutrients';
import type { DiaryEntry } from '@/features/nutrition/types';
import { useProfile } from '@/features/profile/hooks';
import { goalTag } from '@/features/profile/labels';
import { DEFAULT_MEAL_SLOTS } from '@/features/profile/types';
import { useData } from '@/services/data/DataProvider';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { addDays, ageOn, diffInDays, formatDayLong, relativeDayLabel, toDayKey, type DayKey } from '@/utils/dates';
import { friendlyError } from '@/utils/errors';

const EMPTY_ENTRIES: DiaryEntry[] = [];

/** Entries by meal. Entries in a meal that was removed from settings still show, after the person's meals. */
function groupDiary(entries: readonly DiaryEntry[], slotKeys: readonly string[]) {
  const groups = new Map<string, DiaryEntry[]>();
  for (const e of entries) {
    const list = groups.get(e.mealKey);
    if (list) list.push(e);
    else groups.set(e.mealKey, [e]);
  }
  const orphans = [...groups.keys()].filter((k) => !slotKeys.includes(k)).sort();
  return { summary: summarizeDay(entries, slotKeys), byMeal: groups, mealKeys: [...slotKeys, ...orphans] };
}

export default function NutritionScreen() {
  const params = useLocalSearchParams<{ day?: string }>();
  const today = toDayKey();
  const [day, setDay] = useState<DayKey>(() => parseDiaryDay(params.day, today));
  // A link to a specific day (from Today or a notification) moves the diary there.
  const [linkedDay, setLinkedDay] = useState(params.day);
  if (params.day !== linkedDay) {
    setLinkedDay(params.day);
    if (params.day) setDay(parseDiaryDay(params.day, today));
  }

  const profile = useProfile();
  const diary = useDiaryDay(day);
  const previousDay = useDiaryDay(addDays(day, -1));
  const water = useWaterDay(day);
  const targets = useActiveTargets(day);
  const copyDay = useCopyDay();
  const remove = useRemoveDiaryEntry();
  const dialog = useDialog();
  const toast = useToast();
  const { syncNow } = useData();
  const [refreshing, setRefreshing] = useState(false);
  const [dayMenu, setDayMenu] = useState(false);
  const [copySource, setCopySource] = useState<CopySource | null>(null);

  const p = profile.data;
  const slots = p?.mealSlots.length ? p.mealSlots : DEFAULT_MEAL_SLOTS;
  const hideCalories = p?.privacy.hideCalories ?? false;
  const unitSystem = p?.unitSystem ?? 'metric';
  const entries = diary.data ?? EMPTY_ENTRIES;
  const slotKeys = slots.map((s) => s.key);
  const tag = p
    ? goalTag(p.primaryGoal, {
        isMinor: isMinorAge(p.dateOfBirth ? ageOn(p.dateOfBirth, today) : null),
        hideCalories: p.privacy.hideCalories,
        hideWeight: p.privacy.hideWeight,
      })
    : null;

  const { summary, byMeal, mealKeys } = groupDiary(entries, slotKeys);

  const dayOffset = diffInDays(today, day);
  const canGoBack = dayOffset > -MAX_PAST_DIARY_DAYS;
  const canGoForward = dayOffset < MAX_FUTURE_DIARY_DAYS;
  const previousCount = previousDay.data?.length ?? 0;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await Promise.all([profile.refetch(), diary.refetch(), water.refetch(), targets.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const addTo = useCallback((mealKey: string) => router.push({ pathname: '/food/search', params: { meal: mealKey, day } }), [day]);
  const openMeal = useCallback((mealKey: string) => router.push({ pathname: '/food/meal', params: { meal: mealKey, day } }), [day]);
  // The meal that fits the time of day; Add food lets the person pick another.
  const addFood = () => addTo(mealForTime(slots, new Date()));

  const copyPreviousDay = async () => {
    const from = addDays(day, -1);
    const ok = await dialog.confirm({
      title: `Copy ${previousCount} ${previousCount === 1 ? 'food' : 'foods'}?`,
      message: `Everything from ${relativeDayLabel(from, today).toLowerCase()} is added to ${relativeDayLabel(day, today).toLowerCase()}, in the same meals.`,
      confirmLabel: 'Copy',
    });
    if (!ok) return;
    try {
      const created = await copyDay.mutateAsync({ fromDay: from, toDay: day });
      haptics.success();
      toast.show(`Copied ${created.length} ${created.length === 1 ? 'food' : 'foods'}.`, {
        tone: 'success',
        actionLabel: 'Undo',
        onAction: () => void Promise.all(created.map((e) => remove.mutateAsync(e.id))).catch(() => toast.show('Could not undo every copy.', { tone: 'error' })),
      });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not copy these foods.'), { tone: 'error' });
    }
  };

  const dayActions: SheetAction[] = [
    {
      key: 'copy-from',
      label: `Copy from ${relativeDayLabel(addDays(day, -1), today).toLowerCase()}`,
      icon: ClipboardCopy,
      disabled: previousCount === 0,
      hint: `${previousCount} ${previousCount === 1 ? 'food' : 'foods'}`,
      onPress: () => void copyPreviousDay(),
    },
    { key: 'copy-to', label: 'Copy this day to…', icon: Copy, disabled: entries.length === 0, onPress: () => setCopySource({ kind: 'day', fromDay: day, count: entries.length }) },
    { key: 'scan', label: 'Scan a barcode', icon: ScanBarcode, onPress: () => router.push({ pathname: '/food/scan', params: { day } }) },
    { key: 'recipes', label: 'Recipes', icon: ChefHat, onPress: () => router.push('/recipes') },
    { key: 'create', label: 'Create a food', icon: PencilLine, onPress: () => router.push('/food/custom') },
    { key: 'meals', label: 'Edit meal names', icon: Utensils, onPress: () => router.push('/profile/meals') },
  ];

  if (profile.isError) return <ErrorState onRetry={() => void profile.refetch()} />;

  return (
    <Screen insetBottom={false} tabRoot refreshing={refreshing} onRefresh={() => void refresh()} testID="nutrition-screen">
      <TabHeader
        title="Nutrition."
        subtitle={[tag, 'Daily food diary'].filter(Boolean).join(' · ')}
        actions={<IconButton icon={MoreHorizontal} accessibilityLabel="Diary options" onPress={() => setDayMenu(true)} testID="diary-menu" />}
      />

      <DateBar
        day={day}
        today={today}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onChange={(next) => {
          haptics.selection();
          setDay(next);
        }}
      />

      {dayOffset > 0 ? (
        <Text variant="supporting" color="textSecondary" testID="planning-note">
          Planning ahead: foods added here count toward {relativeDayLabel(day, today).toLowerCase()}.
        </Text>
      ) : null}

      {diary.isError ? (
        <ErrorState message="This day's diary could not be loaded." onRetry={() => void diary.refetch()} />
      ) : diary.isPending || profile.isPending || targets.isPending ? (
        <View style={styles.stack}>
          <Skeleton height={170} radius={16} />
          <Skeleton height={88} radius={16} />
          <Skeleton height={88} radius={16} />
        </View>
      ) : (
        <View style={styles.stack}>
          <DaySummaryCard
            totals={summary.totals}
            targets={targets.data ?? null}
            hideCalories={hideCalories}
            onSetTargets={() => router.push('/profile/targets')}
            onViewNutrients={() => router.push({ pathname: '/food/nutrients', params: { day } })}
            testID="day-summary"
          />

          {entries.length === 0 && previousCount > 0 && dayOffset <= 0 ? (
            <Card variant="outline" style={styles.copyCard}>
              <Text variant="supporting" color="textSecondary" style={styles.flex}>
                Eating the same as {relativeDayLabel(addDays(day, -1), today).toLowerCase()}?
              </Text>
              <Button label="Copy" icon={ClipboardCopy} variant="secondary" size="compact" onPress={() => void copyPreviousDay()} loading={copyDay.isPending} testID="copy-previous" />
            </Card>
          ) : null}

          <View style={styles.sectionHead}>
            <Text variant="section" accessibilityRole="header" style={styles.flex}>
              Food diary
            </Text>
            <Button label="Add food" icon={Plus} variant="ghost" size="compact" onPress={addFood} style={styles.headLink} testID="diary-add-food" />
          </View>

          {mealKeys.map((key) => (
            <MealCard
              key={key}
              mealKey={key}
              name={mealName(slots, key)}
              entries={byMeal.get(key) ?? EMPTY_ENTRIES}
              totals={summary.byMeal[key]}
              hideCalories={hideCalories}
              onOpen={openMeal}
              onAdd={addTo}
            />
          ))}

          {water.isError ? (
            <ErrorState message="Water could not be loaded." onRetry={() => void water.refetch()} />
          ) : (
            <WaterCard
              day={day}
              logs={water.data ?? []}
              targetMl={targets.data?.trackWater ? (targets.data.waterMl ?? null) : null}
              unitSystem={unitSystem}
              testID="water-card"
            />
          )}

          <Button label="Add food" icon={Plus} fullWidth onPress={addFood} testID="add-food" />
        </View>
      )}

      <ActionSheet visible={dayMenu} onClose={() => setDayMenu(false)} title={relativeDayLabel(day, today)} subtitle={formatDayLong(day)} actions={dayActions} testID="day-menu" />
      <CopySheet source={copySource} slots={slots} today={today} onClose={() => setCopySource(null)} onCopied={(to) => setDay(to)} />
    </Screen>
  );
}

function DateBar({
  day,
  today,
  canGoBack,
  canGoForward,
  onChange,
}: {
  day: DayKey;
  today: DayKey;
  canGoBack: boolean;
  canGoForward: boolean;
  onChange: (day: DayKey) => void;
}) {
  const { colors } = useTheme();
  const isToday = day === today;
  return (
    <View style={[styles.dateBar, { backgroundColor: colors.surface }]} testID="date-bar">
      <IconButton icon={ChevronLeft} accessibilityLabel="Previous day" onPress={() => onChange(addDays(day, -1))} disabled={!canGoBack} testID="day-prev" />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Showing ${relativeDayLabel(day, today)}, ${formatDayLong(day)}`}
        accessibilityHint={isToday ? undefined : 'Goes back to today'}
        onPress={() => onChange(today)}
        disabled={isToday}
        style={styles.dateLabel}
        testID="day-label"
      >
        <Text variant="bodyStrong" align="center">
          {relativeDayLabel(day, today)}
        </Text>
        <Text variant="meta" color="textSecondary" align="center">
          {isToday ? formatDayLong(day) : 'Tap to go to today'}
        </Text>
      </PressableScale>
      <IconButton icon={ChevronRight} accessibilityLabel="Next day" onPress={() => onChange(addDays(day, 1))} disabled={!canGoForward} testID="day-next" />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xs },
  headLink: { marginRight: -SPACING.sm },
  flex: { flex: 1 },
  copyCard: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  dateBar: { flexDirection: 'row', alignItems: 'center', borderRadius: RADII.card, paddingHorizontal: SPACING.xxs, minHeight: 56 },
  dateLabel: { flex: 1, alignItems: 'center', paddingVertical: SPACING.xs },
});
