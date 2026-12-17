import { ATTRIBUTION, type FoodItem } from '@shared/food-model.ts';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, CopyPlus, Minus, Pencil, Plus, SearchX, Star } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup } from '@/components/ui/Chip';
import { Badge, EmptyState, LoadingState } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { NumberField } from '@/components/ui/NumberField';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { foodArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import { formatQuantity } from '@/features/nutrition/components/FoodRow';
import { MacroSummary, NutrientTable } from '@/features/nutrition/components/NutritionFacts';
import { MealPickerSheet } from '@/features/nutrition/components/MealPickerSheet';
import { parseDiaryDay, parseMealKey, parseQuantityParam } from '@/features/nutrition/diary-target';
import { completeFoodPick, foodPickRequestFor, handedOffSnapshot, type FoodPickRequest } from '@/features/nutrition/food-picker';
import { useFoodFavorites, useSetFoodFavorite } from '@/features/nutrition/hooks';
import { allergenHints } from '@/features/nutrition/logic/allergens';
import { defaultServing, snapshotToItem } from '@/features/nutrition/logic/food-list';
import { mealName } from '@/features/nutrition/logic/meals';
import { scaleNutrients, snapshotFood } from '@/features/nutrition/logic/nutrients';
import {
  amountUnitsFor,
  defaultAmountUnit,
  maxAmountIn,
  portionFromAmount,
  portionFromServings,
  type AmountMode,
  type AmountUnit,
} from '@/features/nutrition/logic/portion';
import { FOOD_ID_RE, useFoodItem, type ResolvedFood } from '@/features/nutrition/resolve';
import { useLogFood } from '@/features/nutrition/useLogFood';
import { useProfile } from '@/features/profile/hooks';
import { ALLERGEN_LABELS } from '@/features/profile/labels';
import { DEFAULT_MEAL_SLOTS, type Profile } from '@/features/profile/types';
import { haptics } from '@/services/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';
import { relativeDayLabel, toDayKey } from '@/utils/dates';

type Params = { id?: string; meal?: string; day?: string; pick?: string; from?: string; serving?: string; qty?: string };

const MAX_SERVING_CHIPS = 8;

function sourceLabel(item: FoodItem): string {
  switch (item.source) {
    case 'custom':
      return 'Your food';
    case 'recipe':
      return 'Your recipe';
    default:
      return item.attribution ?? ATTRIBUTION[item.source];
  }
}

/** Where a food comes from, in a few words for the subtitle. The full credit is shown below. */
function entryLabel(item: FoodItem): string {
  switch (item.source) {
    case 'custom':
      return 'Your food';
    case 'recipe':
      return 'Your recipe';
    case 'off':
      return 'Open Food Facts entry';
    default:
      return 'USDA database entry';
  }
}

function notFoundMessage(status: ResolvedFood['status']): string {
  switch (status) {
    case 'offline':
      return "You're offline and this food isn't saved on this device yet. Try again when you're connected.";
    case 'unavailable':
    case 'rate_limited':
      return 'The food database did not respond. Try again in a moment.';
    default:
      return 'It may have been deleted, or the link is out of date.';
  }
}

export default function FoodDetailScreen() {
  const params = useLocalSearchParams<Params>();
  const id = typeof params.id === 'string' && FOOD_ID_RE.test(params.id) ? params.id : undefined;
  // Decided once: after the choice is delivered the screen closes, and must not flash into diary mode.
  const [request] = useState(() => foodPickRequestFor(params.pick));
  const resolved = useFoodItem(id);
  const profile = useProfile();
  const fallback = useMemo(() => (id ? handedOffSnapshot(id) : null), [id]);

  const live = resolved.data?.item ?? null;
  const item = live ?? (resolved.data && fallback ? snapshotToItem(fallback) : null);

  if (!id) {
    return <NotFound message="This link doesn't point to a food." />;
  }
  if (resolved.isPending || profile.isPending) {
    return (
      <Screen>
        <ScreenHeader title="Food" back backLabel="Back" />
        <LoadingState label="Loading food" />
      </Screen>
    );
  }
  if (!item || !profile.data) {
    return <NotFound message={notFoundMessage(resolved.data?.status ?? 'unavailable')} onRetry={() => void resolved.refetch()} />;
  }
  return (
    <FoodDetail
      key={item.id}
      item={item}
      notice={live ? (resolved.data?.origin === 'cache' ? 'cache' : null) : 'snapshot'}
      request={request}
      params={params}
      profile={profile.data}
    />
  );
}

function NotFound({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Screen>
      <ScreenHeader title="Food" back backLabel="Back" />
      <EmptyState icon={SearchX} title="Food not found" message={message} actionLabel={onRetry ? 'Try again' : undefined} onAction={onRetry} testID="food-not-found" />
    </Screen>
  );
}

interface DetailProps {
  item: FoodItem;
  /** Why the values may be out of date. */
  notice: 'cache' | 'snapshot' | null;
  request: FoodPickRequest | null;
  params: Params;
  profile: Profile;
}

function FoodDetail({ item, notice, request, params, profile }: DetailProps) {
  const { colors } = useTheme();
  const toast = useToast();
  const logger = useLogFood();
  const favorites = useFoodFavorites();
  const setFavorite = useSetFoodFavorite();
  const slots = profile.mealSlots.length ? profile.mealSlots : DEFAULT_MEAL_SLOTS;
  const today = toDayKey();
  const day = parseDiaryDay(params.day, today);
  const [chosenMeal, setChosenMeal] = useState<string | null>(null);
  const meal = parseMealKey(chosenMeal ?? params.meal, slots);
  const hideCalories = profile.privacy.hideCalories;

  const servings = item.servings.length > 0 ? item.servings : [{ id: `100${item.baseUnit}`, label: `100 ${item.baseUnit}`, amount: 100 }];
  const [mode, setMode] = useState<AmountMode>('servings');
  const [servingId, setServingId] = useState(() =>
    servings.some((s) => s.id === params.serving) ? params.serving! : (defaultServing(item)?.id ?? servings[0]!.id),
  );
  const [quantity, setQuantity] = useState<number | null>(() => parseQuantityParam(params.qty) ?? 1);
  const units = amountUnitsFor(item.baseUnit);
  const [unit, setUnit] = useState<AmountUnit>(() => defaultAmountUnit(item.baseUnit, profile.unitSystem));
  const [amountValue, setAmountValue] = useState<number | null>(null);
  const [view, setView] = useState<'portion' | 'per100'>('portion');
  const [mealSheet, setMealSheet] = useState(false);
  const [servingSheet, setServingSheet] = useState(false);
  const [busy, setBusy] = useState(false);

  const serving = servings.find((s) => s.id === servingId) ?? servings[0]!;
  const portion = mode === 'servings' ? portionFromServings(serving, quantity) : portionFromAmount(amountValue, unit, item.baseUnit);
  const nutrients = view === 'per100' ? item.nutrientsPer100 : portion.ok ? scaleNutrients(item.nutrientsPer100, portion.serving.amount * portion.quantity) : null;
  const isFavorite = (favorites.data ?? []).some((f) => f.food.foodId === item.id);
  const hits = allergenHints(item, profile.allergies);
  const incomplete = item.isIncomplete === true || item.nutrientsPer100.energy_kcal === undefined;
  const mealLabel = mealName(slots, meal);
  const editable = item.source === 'custom' || item.source === 'recipe';

  const switchMode = (next: AmountMode) => {
    if (next === mode) return;
    // Carry the current amount across so switching never loses what was entered.
    if (next === 'weight' && portion.ok && amountValue === null) {
      const total = portion.serving.amount * portion.quantity;
      setAmountValue(Math.round((total / unit.toBase) * 10 ** unit.decimals) / 10 ** unit.decimals);
    }
    setMode(next);
  };

  const step = (direction: 1 | -1) => {
    haptics.selection();
    const q = quantity ?? 0;
    const increment = q < 1 || (direction === -1 && q <= 1) ? 0.25 : q < 5 ? 0.5 : 1;
    const next = Math.round((q + direction * increment) / increment) * increment;
    setQuantity(Math.min(100, Math.max(0.25, Math.round(next * 100) / 100)));
  };

  const toggleFavorite = () => {
    haptics.selection();
    setFavorite.mutate(
      { food: snapshotFood(item, portion.ok ? portion.serving : serving), favorite: !isFavorite },
      {
        onSuccess: () => toast.show(isFavorite ? 'Removed from favorites.' : 'Added to favorites.'),
        onError: () => toast.show('Could not update favorites.', { tone: 'error' }),
      },
    );
  };

  const confirm = async () => {
    if (!portion.ok || busy) return;
    const snapshot = snapshotFood(item, portion.serving);
    if (request) {
      if (completeFoodPick(request.id, { food: snapshot, quantity: portion.quantity })) {
        haptics.success();
        router.dismiss(params.from === 'search' ? 2 : 1);
      } else {
        toast.show('This selection is no longer needed.', { tone: 'info' });
        router.back();
      }
      return;
    }
    setBusy(true);
    const added = await logger.log({ food: snapshot, quantity: portion.quantity, dayKey: day, mealKey: meal, mealLabel, item });
    setBusy(false);
    if (added) {
      // Logged from a copy just saved: close the database entry it was copied from too, back to where the search began.
      if (params.from === 'copy' && router.canDismiss()) router.dismiss(2);
      else if (router.canGoBack()) router.back();
      else router.replace('/nutrition');
    }
  };

  const confirmLabel = request ? request.confirmLabel : `Add to ${mealLabel}`;

  return (
    <Screen
      testID="food-detail"
      footer={
        <View style={styles.footer}>
          {!portion.ok ? (
            <Text variant="supporting" color="danger" accessibilityLiveRegion="polite" testID="portion-problem">
              {portion.problem}
            </Text>
          ) : null}
          <Button label={confirmLabel} icon={Plus} fullWidth onPress={() => void confirm()} disabled={!portion.ok} loading={busy} testID="confirm-food" />
        </View>
      }
    >
      <ScreenHeader
        title={item.name}
        subtitle={[item.brand, entryLabel(item), request ? null : 'Edit your serving'].filter(Boolean).join(' · ')}
        back
        backLabel="Back"
        hero={<FoodArt kind={foodArtFor(item.name)} height={150} radius={RADII.lg} testID="food-art" />}
        right={
          <IconButton
            icon={Star}
            accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            selected={isFavorite}
            color={isFavorite ? colors.motivationText : undefined}
            onPress={toggleFavorite}
            disabled={setFavorite.isPending}
            testID="toggle-favorite"
          />
        }
      />

      <View style={styles.meta}>
        {item.source === 'custom' || item.source === 'recipe' || incomplete ? (
          <View style={styles.badges}>
            {item.source === 'custom' ? <Badge label="Your food" tone="accent" /> : null}
            {item.source === 'recipe' ? <Badge label="Recipe" tone="progress" /> : null}
            {incomplete ? <Badge label="Values missing" tone="motivation" /> : null}
          </View>
        ) : null}
        <Text variant="meta" color="textTertiary">
          Source: {sourceLabel(item)}
          {item.barcode ? ` · Barcode ${item.barcode}` : ''}
        </Text>
      </View>

      {notice === 'snapshot' ? (
        <InlineAlert
          tone="info"
          title="Saved values"
          message="This food couldn't be loaded, so these are the values saved when you last used it."
          testID="snapshot-notice"
        />
      ) : notice === 'cache' ? (
        <InlineAlert tone="info" title="Offline copy" message="Showing the values saved on this device. They may have changed in the food database." testID="cache-notice" />
      ) : null}

      {hits.length > 0 ? (
        <InlineAlert
          tone="danger"
          title="Check the label"
          message={`The name suggests ${hits.map((a) => ALLERGEN_LABELS[a].toLowerCase()).join(', ')}, which you listed as allergies. Food data can be wrong or incomplete, so always check the package.`}
          testID="allergen-alert"
        />
      ) : null}

      {incomplete ? (
        <InlineAlert
          tone="info"
          title="Some values are missing"
          message="This food doesn't list every value, including calories. Days that include it show totals as approximate."
          testID="incomplete-notice"
        />
      ) : null}

      <Card style={styles.card}>
        <Text variant="supporting" color="textSecondary" accessibilityRole="header">
          Serving size
        </Text>
        <SegmentedControl
          accessibilityLabel="Log by serving or by amount"
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'servings', label: 'Servings' },
            { value: 'weight', label: item.baseUnit === 'ml' ? 'Volume' : 'Weight' },
          ]}
          testID="amount-mode"
        />
        {mode === 'servings' ? (
          <>
            {servings.length <= MAX_SERVING_CHIPS ? (
              <ChipGroup
                accessibilityLabel="Serving size"
                options={servings.map((s) => ({ value: s.id, label: s.label }))}
                value={serving.id}
                onChange={setServingId}
                testID="serving"
              />
            ) : (
              <Button
                label={serving.label}
                trailingIcon={ChevronDown}
                variant="outline"
                accessibilityLabel={`Serving size: ${serving.label}. Change`}
                onPress={() => setServingSheet(true)}
                testID="serving-picker"
              />
            )}
            <View style={styles.quantityRow}>
              <Text variant="bodyStrong" style={styles.flex}>
                Servings
              </Text>
              <IconButton icon={Minus} variant="tonal" accessibilityLabel="Fewer servings" onPress={() => step(-1)} disabled={(quantity ?? 0) <= 0.25} testID="qty-minus" />
              <NumberField
                value={quantity}
                onChange={setQuantity}
                decimals={2}
                max={100}
                accessibilityLabel="Number of servings"
                invalid={!portion.ok}
                style={styles.quantity}
                testID="qty-input"
              />
              <IconButton icon={Plus} variant="tonal" accessibilityLabel="More servings" onPress={() => step(1)} disabled={(quantity ?? 0) >= 100} testID="qty-plus" />
            </View>
          </>
        ) : (
          <View style={styles.quantityRow}>
            <NumberField
              value={amountValue}
              onChange={setAmountValue}
              decimals={unit.decimals}
              max={maxAmountIn(unit)}
              accessibilityLabel={`Amount in ${unit.label}`}
              placeholder="0"
              invalid={!portion.ok && amountValue !== null}
              style={styles.amount}
              testID="amount-input"
            />
            <ChipGroup
              accessibilityLabel="Unit"
              options={units.map((u) => ({ value: u.key, label: u.label }))}
              value={unit.key}
              onChange={(key) => {
                const next = units.find((u) => u.key === key);
                if (!next || next.key === unit.key) return;
                // Keep the same physical amount when switching units.
                if (amountValue !== null) setAmountValue(Math.round(((amountValue * unit.toBase) / next.toBase) * 10 ** next.decimals) / 10 ** next.decimals);
                setUnit(next);
              }}
              testID="amount-unit"
            />
          </View>
        )}
        {portion.ok ? (
          <Text variant="supporting" color="textSecondary" testID="portion-total">
            {portion.quantity === 1 ? portion.serving.label : `${formatQuantity(portion.quantity)} × ${portion.serving.label}`} = {Math.round(portion.serving.amount * portion.quantity * 10) / 10}{' '}
            {item.baseUnit}
          </Text>
        ) : null}
        {request ? null : (
          <Button
            label={`${mealLabel} · ${relativeDayLabel(day, today)}`}
            trailingIcon={ChevronDown}
            variant="ghost"
            size="compact"
            accessibilityLabel={`Adding to ${mealLabel}, ${relativeDayLabel(day, today)}. Change meal`}
            onPress={() => setMealSheet(true)}
            style={styles.mealButton}
            testID="detail-meal"
          />
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="cardTitle" accessibilityRole="header">
          {view === 'per100' ? `Nutrition per 100 ${item.baseUnit}` : 'Nutrition per serving'}
        </Text>
        <SegmentedControl
          accessibilityLabel="Show nutrition for"
          value={view}
          onChange={setView}
          options={[
            { value: 'portion', label: 'This amount' },
            { value: 'per100', label: `Per 100 ${item.baseUnit}` },
          ]}
          testID="nutrition-view"
        />
        {nutrients ? (
          <>
            <MacroSummary nutrients={nutrients} hideCalories={hideCalories} testID="macro-summary" />
            <NutrientTable nutrients={nutrients} hideCalories={hideCalories} testID="nutrient-table" />
          </>
        ) : (
          <Text variant="supporting" color="textSecondary">
            Enter an amount to see its nutrition.
          </Text>
        )}
      </Card>

      {profile.allergies.length > 0 && hits.length === 0 ? (
        <Text variant="meta" color="textTertiary">
          FORM can’t confirm allergens. Always check the package label.
        </Text>
      ) : null}

      {editable ? (
        <Button
          label={item.source === 'recipe' ? 'Edit recipe' : 'Edit food details'}
          icon={Pencil}
          variant="secondary"
          fullWidth
          onPress={() =>
            router.push(item.source === 'recipe' ? `/recipes/${encodeURIComponent(item.sourceId)}` : { pathname: '/food/custom', params: { id: item.sourceId } })
          }
          testID="edit-food"
        />
      ) : request ? null : (
        <Button
          label="Save as custom food"
          icon={CopyPlus}
          variant="secondary"
          fullWidth
          accessibilityHint="Opens a copy of this food that you can change"
          onPress={() =>
            router.push({ pathname: '/food/custom', params: { copy: item.id, serving: portion.ok ? portion.serving.id : serving.id, meal, day } })
          }
          testID="save-as-custom"
        />
      )}

      <MealPickerSheet visible={mealSheet} onClose={() => setMealSheet(false)} title="Add to which meal?" slots={slots} value={meal} onPick={setChosenMeal} testID="detail-meal-sheet" />
      <ActionSheet
        visible={servingSheet}
        onClose={() => setServingSheet(false)}
        title="Serving size"
        actions={servings.map((s) => ({ key: s.id, label: s.label, hint: s.id === serving.id ? 'Selected' : undefined, onPress: () => setServingId(s.id) }))}
        testID="serving-sheet"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: SPACING.xs },
  meta: { gap: SPACING.xs, marginTop: -SPACING.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  card: { gap: SPACING.md },
  quantityRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  quantity: { minWidth: 72 },
  amount: { minWidth: 112, flex: 1 },
  flex: { flex: 1 },
  mealButton: { alignSelf: 'flex-start' },
});
