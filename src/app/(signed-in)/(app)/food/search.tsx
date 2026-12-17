import { ATTRIBUTION, type FoodItem } from '@shared/food-model.ts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChefHat, History, PencilLine, Plus, RefreshCw, Search, SearchX, Star } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, LoadingState } from '@/components/ui/display';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { FoodRow, portionSummary } from '@/features/nutrition/components/FoodRow';
import { MealPickerSheet } from '@/features/nutrition/components/MealPickerSheet';
import { parseDiaryDay, parseMealKey } from '@/features/nutrition/diary-target';
import { cancelFoodPick, completeFoodPick, foodPickRequestFor, handOffSnapshot } from '@/features/nutrition/food-picker';
import { searchReferenceFoods, searchRemoteFoods, type RemoteStatus } from '@/features/nutrition/food-search';
import { useCustomFoods, useFoodFavorites, useRecentFoods, useRecipes, useRememberFoods } from '@/features/nutrition/hooks';
import { allergenHints } from '@/features/nutrition/logic/allergens';
import { choiceFromItem, choiceFromSnapshot, dedupeChoiceLists, matchesWords, queryWords, type FoodChoice } from '@/features/nutrition/logic/food-list';
import { mealName } from '@/features/nutrition/logic/meals';
import { recipeAsFood } from '@/features/nutrition/logic/nutrients';
import { customFoodToItem } from '@/features/nutrition/repository';
import { useLogFood } from '@/features/nutrition/useLogFood';
import { useProfile } from '@/features/profile/hooks';
import { ALLERGEN_LABELS } from '@/features/profile/labels';
import { DEFAULT_MEAL_SLOTS } from '@/features/profile/types';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { SPACING } from '@/theme/tokens';
import { formatDayMedium, relativeDayLabel, toDayKey } from '@/utils/dates';

type Tab = 'recent' | 'favorites' | 'mine' | 'recipes';

const TABS: { value: Tab; label: string }[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'favorites', label: 'Favorites' },
  { value: 'mine', label: 'My foods' },
  { value: 'recipes', label: 'Recipes' },
];

const REMOTE_PAGE_MIN = 10;
const REMOTE_MAX_PAGES = 5;
const LOCAL_LIMIT = 30;

type Row =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'food'; key: string; choice: FoodChoice }
  | { kind: 'remote-status'; key: string; status: RemoteStatus }
  | { kind: 'remote-loading'; key: string }
  | { kind: 'remote-more'; key: string }
  | { kind: 'attribution'; key: string };

function remoteMessage(status: RemoteStatus): { title: string; message: string; retry: boolean } | null {
  switch (status) {
    case 'offline':
      return { title: "You're offline", message: 'Showing common foods and foods saved on this device.', retry: true };
    case 'unavailable':
      return { title: 'Online search is unavailable', message: 'The food databases did not respond. Try again in a moment.', retry: true };
    case 'rate_limited':
      return { title: 'Too many searches', message: 'Wait a minute, then search again.', retry: true };
    case 'local':
      return { title: 'Online search is off', message: 'This build is not connected to the food databases. Common foods and your own foods still work.', retry: false };
    default:
      return null;
  }
}

export default function FoodSearchScreen() {
  const params = useLocalSearchParams<{ meal?: string; day?: string; pick?: string }>();
  // Decided once: a picker that has just delivered its choice must not flash into diary mode.
  const [request] = useState(() => foodPickRequestFor(params.pick));
  const profile = useProfile();
  const slots = profile.data?.mealSlots.length ? profile.data.mealSlots : DEFAULT_MEAL_SLOTS;
  const hideCalories = profile.data?.privacy.hideCalories ?? false;
  const allergies = profile.data?.allergies;
  const today = toDayKey();
  const day = parseDiaryDay(params.day, today);
  // The person's own choice wins; otherwise the meal from the link, checked against their meals.
  const [chosenMeal, setChosenMeal] = useState<string | null>(null);
  const meal = parseMealKey(chosenMeal ?? params.meal, slots);
  const [mealSheet, setMealSheet] = useState(false);
  const [tab, setTab] = useState<Tab>('recent');
  const [query, setQuery] = useState('');
  const remoteQuery = useDebouncedValue(query.trim().slice(0, 80), 400);
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const logger = useLogFood();
  const remember = useRememberFoods();

  const recents = useRecentFoods();
  const favorites = useFoodFavorites();
  const custom = useCustomFoods();
  const recipes = useRecipes();

  useEffect(() => {
    const id = params.pick;
    return () => cancelFoodPick(id);
  }, [params.pick]);

  const remote = useInfiniteQuery({
    queryKey: ['food_search', remoteQuery],
    queryFn: ({ pageParam }) => searchRemoteFoods(remoteQuery, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      last.status === 'ok' && last.items.length >= REMOTE_PAGE_MIN && pages.length < REMOTE_MAX_PAGES ? pages.length + 1 : undefined,
    enabled: remoteQuery.length >= 2,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });

  const excluded = useMemo(() => new Set(request?.excludeFoodIds ?? []), [request]);

  const saved = useMemo(() => {
    const keep = (c: FoodChoice | null): c is FoodChoice => c !== null && !excluded.has(c.foodId);
    const recipeChoices: FoodChoice[] = [];
    for (const r of recipes.data ?? []) {
      try {
        const c = choiceFromItem(recipeAsFood(r), 'recipe');
        if (keep(c)) recipeChoices.push(c);
      } catch {
        // A recipe without valid ingredients can't be logged; it is still listed under Recipes on its own screen.
      }
    }
    return {
      recent: (recents.data ?? []).map((r) => choiceFromSnapshot(r.food, r.quantity, 'recent')).filter(keep),
      favorites: (favorites.data ?? []).map((f) => choiceFromSnapshot(f.food, 1, 'fav')).filter(keep),
      mine: (custom.data ?? []).map((c) => choiceFromItem(customFoodToItem(c), 'mine')).filter(keep),
      recipes: recipeChoices,
    };
  }, [recents.data, favorites.data, custom.data, recipes.data, excluded]);

  const trimmed = query.trim();
  const searching = trimmed.length > 0;

  const rows = useMemo<Row[]>(() => {
    if (!searching) {
      return saved[tab].map((choice) => ({ kind: 'food', key: choice.key, choice }));
    }
    const words = queryWords(trimmed);
    const match = (c: FoodChoice) => matchesWords(c, words);
    const common = searchReferenceFoods(trimmed, 15)
      .map((f) => choiceFromItem(f, 'common'))
      .filter((c): c is FoodChoice => c !== null && !excluded.has(c.foodId));
    const remoteItems: FoodItem[] = [];
    const seenRemote = new Set<string>();
    for (const page of remote.data?.pages ?? []) {
      for (const item of page.items) {
        if (seenRemote.has(item.id)) continue;
        seenRemote.add(item.id);
        remoteItems.push(item);
      }
    }
    const online = remoteQuery === trimmed.slice(0, 80) ? remoteItems.map((i) => choiceFromItem(i, 'online')).filter((c): c is FoodChoice => c !== null && !excluded.has(c.foodId)) : [];
    const [fav, rec, mine, rcp, com, onl] = dedupeChoiceLists([
      saved.favorites.filter(match),
      saved.recent.filter(match),
      saved.mine.filter(match),
      saved.recipes.filter(match),
      common,
      online,
    ]);
    const yours = [...fav!, ...rec!, ...mine!, ...rcp!].slice(0, LOCAL_LIMIT);
    const out: Row[] = [];
    if (yours.length > 0) {
      out.push({ kind: 'header', key: 'h-yours', title: 'Your foods' });
      for (const c of yours) out.push({ kind: 'food', key: c.key, choice: c });
    }
    if (com!.length > 0) {
      out.push({ kind: 'header', key: 'h-common', title: 'Common foods' });
      for (const c of com!) out.push({ kind: 'food', key: c.key, choice: c });
    }
    if (trimmed.length >= 2) {
      out.push({ kind: 'header', key: 'h-online', title: 'Food databases' });
      const first = remote.data?.pages[0];
      const stale = remoteQuery !== trimmed.slice(0, 80);
      if (stale || (remote.isFetching && !remote.isFetchingNextPage)) out.push({ kind: 'remote-loading', key: 'remote-loading' });
      else if (remote.isError && !first) out.push({ kind: 'remote-status', key: 'remote-status', status: 'unavailable' });
      else if (first && first.status !== 'ok') out.push({ kind: 'remote-status', key: 'remote-status', status: first.status });
      else {
        for (const c of onl!) out.push({ kind: 'food', key: c.key, choice: c });
        if (remote.hasNextPage || remote.isFetchingNextPage) out.push({ kind: 'remote-more', key: 'remote-more' });
        if (onl!.length > 0) out.push({ kind: 'attribution', key: 'attribution' });
      }
    }
    return out;
  }, [searching, saved, tab, trimmed, remote.data, remote.isFetching, remote.isFetchingNextPage, remote.hasNextPage, remote.isError, remoteQuery, excluded]);

  const notice = (choice: FoodChoice) => {
    if (!allergies?.length) return null;
    const hits = allergenHints({ name: choice.title, brand: choice.brand }, allergies);
    return hits.length > 0 ? `Check label: ${hits.map((a) => ALLERGEN_LABELS[a].toLowerCase()).join(', ')}` : null;
  };

  const openFood = (choice: FoodChoice) => {
    if (choice.item && (choice.item.source === 'usda' || choice.item.source === 'off')) void remember([choice.item]);
    handOffSnapshot(choice.snapshot);
    router.push({
      pathname: '/food/[id]',
      params: {
        id: choice.foodId,
        serving: choice.snapshot.servingId,
        ...(choice.quantity !== 1 ? { qty: String(choice.quantity) } : {}),
        ...(request ? { pick: request.id, from: 'search' } : { meal, day }),
      },
    });
  };

  const quickAdd = (choice: FoodChoice) => {
    if (request) {
      if (completeFoodPick(request.id, { food: choice.snapshot, quantity: choice.quantity })) router.back();
      else toast.show('This selection is no longer needed.', { tone: 'info' });
      return;
    }
    void logger.log({ food: choice.snapshot, quantity: choice.quantity, dayKey: day, mealKey: meal, mealLabel: mealName(slots, meal), item: choice.item });
  };

  const scanParams = request ? { pick: request.id, from: 'search' } : { meal, day };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/nutrition'));
  const mealLabel = mealName(slots, meal);
  const dayLabel = relativeDayLabel(day, today);

  const renderItem = ({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'header':
        return (
          <Text variant="supportingStrong" color="textSecondary" accessibilityRole="header" style={styles.header}>
            {item.title}
          </Text>
        );
      case 'food': {
        const c = item.choice;
        return (
          <FoodRow
            title={c.title}
            brand={c.brand}
            subtitle={portionSummary(c.snapshot, c.quantity, hideCalories)}
            source={c.source}
            incomplete={c.incomplete}
            notice={notice(c)}
            onPress={() => openFood(c)}
            onQuickAdd={c.incomplete ? undefined : () => quickAdd(c)}
            quickAddLabel={request ? `${request.confirmLabel}: ${c.title}` : `Add ${c.title} to ${mealLabel}`}
            testID={`food-${item.key}`}
          />
        );
      }
      case 'remote-loading':
        return <LoadingState inline label="Searching food databases" />;
      case 'remote-status': {
        const m = remoteMessage(item.status);
        if (!m) return null;
        return (
          <InlineAlert
            tone="info"
            title={m.title}
            message={m.message}
            actionLabel={m.retry ? 'Try again' : undefined}
            onAction={m.retry ? () => void remote.refetch() : undefined}
            style={styles.status}
            testID="remote-status"
          />
        );
      }
      case 'remote-more':
        return (
          <Button
            label={remote.isFetchingNextPage ? 'Loading more' : 'Show more results'}
            icon={RefreshCw}
            variant="ghost"
            size="compact"
            loading={remote.isFetchingNextPage}
            onPress={() => void remote.fetchNextPage()}
            style={styles.center}
            testID="remote-more"
          />
        );
      case 'attribution':
        return (
          <Text variant="meta" color="textTertiary" align="center" style={styles.attribution}>
            Data from {ATTRIBUTION.usda} and {ATTRIBUTION.off}. Values can contain errors; check the label when it matters.
          </Text>
        );
    }
  };

  const savedLoading = { recent: recents.isPending, favorites: favorites.isPending, mine: custom.isPending, recipes: recipes.isPending }[tab];
  const remoteDone = trimmed.length < 2 || (!remote.isFetching && remoteQuery === trimmed.slice(0, 80));
  const nothingFound = searching && remoteDone && !rows.some((r) => r.kind === 'food' || r.kind === 'remote-status');

  return (
    <Screen scroll={false} testID="food-search">
      <ScreenHeader
        title={request ? request.title : 'Add food.'}
        subtitle={request ? null : `${mealLabel} · ${formatDayMedium(day)}`}
        onSubtitlePress={request ? undefined : () => setMealSheet(true)}
        subtitleAccessibilityLabel={`Adding to ${mealLabel}, ${dayLabel}. Change meal`}
        back
        backLabel="Back"
        onBack={close}
        right={request ? <Button label="Cancel" variant="ghost" size="compact" onPress={close} testID="search-done" /> : null}
        testID="search-header"
      />
      <TextField
        label="Search foods"
        hideLabel
        placeholder="Search foods or brands"
        leftIcon={Search}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        autoCorrect={false}
        maxLength={80}
        clearButtonMode="while-editing"
        testID="food-search-input"
      />
      <View style={styles.actions}>
        <Button
          label="Scan barcode"
          variant="tonal"
          tone="accent"
          onPress={() => router.push({ pathname: '/food/scan', params: scanParams })}
          style={styles.flex}
          testID="open-scan"
        />
        <Button label="Create food" variant="tonal" tone="hydration" onPress={() => router.push('/food/custom')} style={styles.flex} testID="create-food" />
      </View>

      {searching ? null : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled" style={styles.chipRow}>
          {TABS.map((t) => (
            <Chip key={t.value} label={t.label} role="radio" selected={tab === t.value} onPress={() => setTab(t.value)} testID={`food-tab-${t.value}`} />
          ))}
        </ScrollView>
      )}

      {!searching && savedLoading ? (
        <LoadingState />
      ) : !searching && rows.length === 0 ? (
        <TabEmpty tab={tab} />
      ) : nothingFound ? (
        <EmptyState
          icon={SearchX}
          title="No foods found"
          message="Check the spelling or try fewer words. You can also create the food from its label."
          actionLabel="Create a food"
          onAction={() => router.push('/food/custom')}
          compact
          testID="search-empty"
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          style={styles.list}
          contentContainerStyle={{ paddingBottom: insets.bottom + SPACING.xl }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={12}
          windowSize={9}
          ListFooterComponent={
            searching ? undefined : (
              <View style={styles.footer}>
                {tab === 'recipes' ? (
                  <Button label="Manage recipes" icon={ChefHat} variant="ghost" size="compact" onPress={() => router.push('/recipes')} style={styles.center} testID="manage-recipes" />
                ) : null}
                {request ? null : <Button label="Create recipe" icon={Plus} fullWidth onPress={() => router.push('/recipes/new')} testID="create-recipe" />}
              </View>
            )
          }
          testID="food-results"
        />
      )}

      <MealPickerSheet
        visible={mealSheet}
        onClose={() => setMealSheet(false)}
        title="Add to which meal?"
        slots={slots}
        value={meal}
        onPick={setChosenMeal}
        testID="search-meal-sheet"
      />
    </Screen>
  );
}

function TabEmpty({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'recent':
      return <EmptyState icon={History} title="Nothing logged yet" message="Search for a food or scan a barcode. Foods you log show up here for quick adding." compact testID="tab-empty" />;
    case 'favorites':
      return <EmptyState icon={Star} title="No favorites yet" message="Tap the star on a food's page to keep it here." compact testID="tab-empty" />;
    case 'mine':
      return (
        <EmptyState
          icon={PencilLine}
          title="No foods of your own"
          message="Create a food from its nutrition label, or one the databases don't have."
          actionLabel="Create a food"
          onAction={() => router.push('/food/custom')}
          compact
          testID="tab-empty"
        />
      );
    case 'recipes':
      return (
        <EmptyState
          icon={ChefHat}
          title="No recipes yet"
          message="Build a recipe once, then log a serving in one tap."
          actionLabel="Create a recipe"
          onAction={() => router.push('/recipes/new')}
          compact
          testID="tab-empty"
        />
      );
  }
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: -SPACING.sm },
  footer: { gap: SPACING.sm, paddingTop: SPACING.sm },
  flex: { flex: 1 },
  chipRow: { flexGrow: 0, marginTop: -SPACING.sm },
  chips: { gap: SPACING.xs, paddingRight: SPACING.md },
  list: { flex: 1, marginTop: -SPACING.sm },
  header: { paddingTop: SPACING.md, paddingBottom: SPACING.xxs },
  status: { marginTop: SPACING.xs },
  center: { alignSelf: 'center', marginTop: SPACING.xs },
  attribution: { paddingTop: SPACING.md, paddingHorizontal: SPACING.md },
});
