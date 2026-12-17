import { router, useLocalSearchParams } from 'expo-router';
import { Minus, Plus, Trash2, UtensilsCrossed } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { InlineAlert } from '@/components/ui/InlineAlert';
import { NumberField } from '@/components/ui/NumberField';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useToast } from '@/components/ui/Toast';
import { foodArtFor } from '@/features/nutrition/art/food-art';
import { FoodArt } from '@/features/nutrition/components/FoodArt';
import { formatQuantity, portionLabel } from '@/features/nutrition/components/FoodRow';
import { MACROS } from '@/features/nutrition/components/NutritionFacts';
import { openFoodPicker } from '@/features/nutrition/food-picker';
import { useRecipe, useRemoveRecipe, useSaveRecipe } from '@/features/nutrition/hooks';
import { scaleNutrients, validateQuantity } from '@/features/nutrition/logic/nutrients';
import { addIngredient, emptyRecipeDraft, recipePreview, recipeToDraft, removeIngredient, sameRecipeDraft, setIngredientQuantity } from '@/features/nutrition/logic/recipe-draft';
import { NUTRITION_LIMITS, type RecipeDraft } from '@/features/nutrition/repository';
import { RecipeSchema } from '@/features/nutrition/schemas';
import type { Recipe } from '@/features/nutrition/types';
import { useProfile } from '@/features/profile/hooks';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { haptics } from '@/services/haptics';
import { RADII, SIZES, SPACING } from '@/theme/tokens';
import { friendlyError } from '@/utils/errors';
import { formatNumber } from '@/utils/units';

const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

export default function RecipeScreen() {
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const isNew = rawId === 'new';
  const id = !isNew && typeof rawId === 'string' && ID_RE.test(rawId) ? rawId : undefined;
  const recipe = useRecipe(id);

  if (isNew) return <RecipeEditor recipe={null} />;
  if (!id) return <NotFound />;
  if (recipe.isPending) {
    return (
      <Screen>
        <ScreenHeader title="Recipe" back backLabel="Back" />
        <LoadingState />
      </Screen>
    );
  }
  if (recipe.isError) return <ErrorState message="This recipe could not be loaded." onRetry={() => void recipe.refetch()} />;
  if (!recipe.data) return <NotFound />;
  return <RecipeEditor key={recipe.data.id} recipe={recipe.data} />;
}

function NotFound() {
  return (
    <Screen>
      <ScreenHeader title="Recipe" back />
      <EmptyState icon={UtensilsCrossed} title="Recipe not found" message="It may have been deleted on another device." testID="recipe-not-found" />
    </Screen>
  );
}

type Field = 'name' | 'servings' | 'cookedWeightG' | 'instructions' | 'ingredients';

function validateDraft(draft: RecipeDraft): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  const result = RecipeSchema.safeParse(draft);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (key === 'name' || key === 'servings' || key === 'cookedWeightG' || key === 'instructions') errors[key] ??= issue.message;
    }
  }
  if (draft.ingredients.length === 0) errors.ingredients = 'Add at least one ingredient.';
  return errors;
}

function RecipeEditor({ recipe }: { recipe: Recipe | null }) {
  const profile = useProfile();
  const save = useSaveRecipe();
  const remove = useRemoveRecipe();
  const toast = useToast();
  const dialog = useDialog();
  const [initial] = useState<RecipeDraft>(() => (recipe ? recipeToDraft(recipe) : emptyRecipeDraft()));
  const [draft, setDraft] = useState<RecipeDraft>(initial);
  const [baseline, setBaseline] = useState<RecipeDraft>(initial);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<string | null>(recipe?.id ?? null);
  const dirty = !sameRecipeDraft(draft, baseline);
  const guard = useUnsavedChangesGuard(dirty, 'This recipe has not been saved.');
  const hideCalories = profile.data?.privacy.hideCalories ?? false;
  const preview = recipePreview(draft);

  const patch = (p: Partial<RecipeDraft>) => setDraft((d) => ({ ...d, ...p }));

  const addIngredients = () => {
    if (draft.ingredients.length >= NUTRITION_LIMITS.maxRecipeIngredients) {
      toast.show(`A recipe can have up to ${NUTRITION_LIMITS.maxRecipeIngredients} ingredients.`, { tone: 'info' });
      return;
    }
    openFoodPicker({
      title: 'Add ingredient',
      confirmLabel: 'Add to recipe',
      excludeFoodIds: savedId ? [`recipe:${savedId}`] : [],
      onPick: ({ food, quantity }) => {
        try {
          setDraft((d) => addIngredient(d, food, quantity));
          setErrors((e) => ({ ...e, ingredients: undefined }));
          toast.show(`Added ${food.name}.`, { tone: 'success' });
        } catch (e) {
          toast.show(friendlyError(e, 'Could not add this ingredient.'), { tone: 'error' });
        }
      },
    });
  };

  const submit = async () => {
    const found = validateDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.show('Check the highlighted fields.', { tone: 'error' });
      return;
    }
    try {
      const saved = await save.mutateAsync({ draft: { ...draft, name: draft.name.trim(), instructions: draft.instructions?.trim() ? draft.instructions.trim() : null }, id: savedId ?? undefined });
      haptics.success();
      const fresh = recipeToDraft(saved);
      setDraft(fresh);
      setBaseline(fresh);
      if (!savedId) {
        setSavedId(saved.id);
        guard.allowLeave();
        router.replace(`/recipes/${saved.id}`);
      }
      toast.show(recipe ? 'Recipe saved. Past diary entries keep their values.' : 'Recipe created.', { tone: 'success' });
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save the recipe.'), { tone: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!savedId) return;
    const ok = await dialog.confirm({
      title: `Delete "${draft.name || 'this recipe'}"?`,
      message: 'Servings you already logged stay in your diary.',
      confirmLabel: 'Delete recipe',
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(savedId);
      guard.allowLeave();
      toast.show('Recipe deleted.');
      if (router.canGoBack()) router.back();
      else router.replace('/recipes');
    } catch {
      toast.show('Could not delete the recipe.', { tone: 'error' });
    }
  };

  const perServing = preview?.perServing;
  const canLog = Boolean(savedId) && !dirty && preview !== null;

  return (
    <Screen
      testID="recipe-editor"
      footer={
        canLog ? (
          <Button
            label="Log a serving"
            icon={Plus}
            fullWidth
            onPress={() => router.push({ pathname: '/food/[id]', params: { id: `recipe:${savedId}` } })}
            testID="recipe-log"
          />
        ) : (
          <Button label={savedId ? 'Save changes' : 'Save recipe'} fullWidth loading={save.isPending} onPress={() => void submit()} testID="recipe-save" />
        )
      }
    >
      <ScreenHeader
        title={savedId ? 'Edit recipe.' : 'Create a recipe.'}
        subtitle="Save your homemade meals for easy logging."
        back
        backLabel="Back"
        hero={<FoodArt kind={foodArtFor(draft.name)} height={130} radius={RADII.lg} testID="recipe-art" />}
      />

      <TextField
        label="Name"
        value={draft.name}
        onChangeText={(name) => patch({ name })}
        error={errors.name}
        maxLength={120}
        autoCapitalize="sentences"
        placeholder="e.g. Chicken rice bowl"
        testID="recipe-name"
      />

      <Card style={styles.servingsCard}>
        <View style={styles.row}>
          <Text variant="bodyStrong" style={styles.flex}>
            Servings
          </Text>
          <IconButton icon={Minus} variant="tonal" accessibilityLabel="Fewer servings" onPress={() => patch({ servings: Math.max(1, draft.servings - 1) })} disabled={draft.servings <= 1} />
          <NumberField
            value={draft.servings}
            onChange={(v) => patch({ servings: v ?? 1 })}
            min={1}
            max={100}
            accessibilityLabel="Servings this recipe makes"
            invalid={Boolean(errors.servings)}
            style={styles.servings}
            testID="recipe-servings"
          />
          <IconButton icon={Plus} variant="tonal" accessibilityLabel="More servings" onPress={() => patch({ servings: Math.min(100, draft.servings + 1) })} disabled={draft.servings >= 100} />
        </View>
        {errors.servings ? (
          <Text variant="meta" color="danger">
            {errors.servings}
          </Text>
        ) : null}
      </Card>

      <View style={styles.group}>
        <Text variant="section">Ingredients</Text>
        {errors.ingredients ? <InlineAlert message={errors.ingredients} testID="recipe-ingredients-error" /> : null}
        {draft.ingredients.map((ing, i) => {
          const kcal = scaleNutrients(ing.food.nutrientsPer100, ing.amount).energy_kcal;
          return (
            <Card
              key={`${ing.food.foodId}-${i}`}
              onPress={() => setEditing(i)}
              accessibilityLabel={`${ing.food.name}, ${portionLabel(ing.food, ing.quantity)}. Edit amount`}
              style={styles.ingredient}
              testID={`ingredient-${i}`}
            >
              <View style={styles.flex}>
                <Text variant="body" numberOfLines={1}>
                  {ing.food.name}
                </Text>
                <Text variant="meta" color="textSecondary" numberOfLines={1}>
                  {[portionLabel(ing.food, ing.quantity), hideCalories ? null : kcal === undefined ? 'calories not listed' : `${formatNumber(kcal)} kcal`]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text variant="supporting" color="textSecondary" tabular>
                {formatNumber(ing.amount, 0)} {ing.food.baseUnit}
              </Text>
              <Text variant="supportingStrong" color="accentText">
                Edit
              </Text>
            </Card>
          );
        })}
        <Button label="Add ingredients" icon={Plus} variant="secondary" onPress={addIngredients} testID="recipe-add-ingredient" />
        <Text variant="meta" color="textTertiary">
          {draft.ingredients.length} of {NUTRITION_LIMITS.maxRecipeIngredients} ingredients
        </Text>
      </View>

      {preview && perServing ? (
        <View style={styles.preview} testID="recipe-preview">
          <Text variant="bodyStrong" color="accentText">
            {[
              'Per serving',
              hideCalories ? null : perServing.energy_kcal === undefined ? null : `${formatNumber(perServing.energy_kcal)} kcal`,
              perServing.protein_g === undefined ? null : `${formatNumber(perServing.protein_g)} g protein`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text variant="supporting" color="textSecondary">
            {[
              `${formatNumber(preview.servingAmount, 0)} g`,
              hideCalories ? null : perServing.energy_kcal === undefined ? 'calories not listed' : null,
              ...MACROS.filter((m) => m.key !== 'protein_g').map((m) => (perServing[m.key] === undefined ? null : `${formatNumber(perServing[m.key]!, 1)} g ${m.label.toLowerCase()}`)),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {preview.hasLiquidIngredients ? (
            <Text variant="meta" color="textTertiary">
              Liquids are counted as 1 ml = 1 g, which is close for water-based ingredients.
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.group}>
        <TextField
          label="Cooked weight"
          optional
          value={draft.cookedWeightG === null ? '' : String(draft.cookedWeightG)}
          onChangeText={(t) => {
            const digits = t.replace(/[^\d]/g, '').slice(0, 5);
            patch({ cookedWeightG: digits ? Number(digits) : null });
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          suffix="g"
          error={errors.cookedWeightG}
          helper={
            preview
              ? `Weigh the finished dish if cooking changed its weight. Ingredients add up to ${formatNumber(preview.rawWeight, 0)} g.`
              : 'Weigh the finished dish if cooking changed its weight.'
          }
          testID="recipe-cooked-weight"
        />
        <TextField
          label="Method"
          optional
          multiline
          value={draft.instructions ?? ''}
          onChangeText={(t) => patch({ instructions: t.slice(0, 5000) || null })}
          error={errors.instructions}
          maxLength={5000}
          placeholder="Steps, notes or a link to the original recipe"
          testID="recipe-instructions"
        />
      </View>

      {savedId && dirty ? (
        <Text variant="meta" color="textTertiary" align="center">
          Unsaved changes
        </Text>
      ) : null}
      {savedId ? <Button label="Delete recipe" icon={Trash2} variant="ghost" onPress={() => void confirmDelete()} style={styles.center} testID="recipe-delete" /> : null}

      <IngredientSheet
        index={editing}
        draft={draft}
        onClose={() => setEditing(null)}
        onSave={(index, quantity) => {
          setDraft((d) => setIngredientQuantity(d, index, quantity));
          setEditing(null);
        }}
        onRemove={(index) => {
          const removed = draft.ingredients[index];
          setDraft((d) => removeIngredient(d, index));
          setEditing(null);
          if (removed) {
            toast.show(`Removed ${removed.food.name}.`, {
              actionLabel: 'Undo',
              onAction: () => setDraft((d) => ({ ...d, ingredients: [...d.ingredients.slice(0, index), removed, ...d.ingredients.slice(index)] })),
            });
          }
        }}
      />
    </Screen>
  );
}

function IngredientSheet({
  index,
  draft,
  onClose,
  onSave,
  onRemove,
}: {
  index: number | null;
  draft: RecipeDraft;
  onClose: () => void;
  onSave: (index: number, quantity: number) => void;
  onRemove: (index: number) => void;
}) {
  const ing = index === null ? undefined : draft.ingredients[index];
  return (
    <Sheet visible={ing !== undefined} onClose={onClose} title={ing?.food.name ?? ''} subtitle={ing?.food.servingLabel} testID="ingredient-sheet">
      {ing && index !== null ? <IngredientForm key={`${index}-${ing.food.foodId}`} index={index} quantity={ing.quantity} servingAmount={ing.food.servingAmount} unit={ing.food.baseUnit} onSave={onSave} onRemove={onRemove} /> : null}
    </Sheet>
  );
}

function IngredientForm({
  index,
  quantity: initial,
  servingAmount,
  unit,
  onSave,
  onRemove,
}: {
  index: number;
  quantity: number;
  servingAmount: number;
  unit: string;
  onSave: (index: number, quantity: number) => void;
  onRemove: (index: number) => void;
}) {
  const [quantity, setQuantity] = useState<number | null>(initial);
  const problem = quantity === null ? 'Enter an amount.' : validateQuantity(quantity, servingAmount);
  return (
    <View style={styles.sheetBody}>
      <View style={styles.row}>
        <Text variant="bodyStrong" style={styles.flex}>
          Servings
        </Text>
        <NumberField value={quantity} onChange={setQuantity} decimals={2} max={100} accessibilityLabel="Number of servings" invalid={Boolean(problem)} style={styles.servings} testID="ingredient-quantity" />
      </View>
      <Text variant="supporting" color={problem ? 'danger' : 'textSecondary'}>
        {problem ?? `${formatQuantity(quantity ?? 0)} × ${formatNumber(servingAmount, 1)} ${unit} = ${formatNumber((quantity ?? 0) * servingAmount, 1)} ${unit}`}
      </Text>
      <Button label="Save" fullWidth disabled={Boolean(problem)} onPress={() => quantity !== null && onSave(index, quantity)} testID="ingredient-save" />
      <Button label="Remove ingredient" icon={Trash2} variant="ghost" onPress={() => onRemove(index)} style={styles.center} testID="ingredient-remove" />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.sm },
  servingsCard: { gap: SPACING.xs, paddingVertical: SPACING.sm },
  preview: { gap: SPACING.xxs },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  servings: { minWidth: 72 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm, minHeight: SIZES.touch + 8 },
  center: { alignSelf: 'center' },
  sheetBody: { gap: SPACING.md },
});
