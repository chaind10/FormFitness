import { router } from 'expo-router';
import { ChefHat, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Divider, EmptyState, ErrorState, ListRow, Skeleton } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { useRecipes } from '@/features/nutrition/hooks';
import { computeRecipeNutrition } from '@/features/nutrition/logic/nutrients';
import type { Recipe } from '@/features/nutrition/types';
import { useProfile } from '@/features/profile/hooks';
import { SPACING } from '@/theme/tokens';
import { formatNumber } from '@/utils/units';

function recipeSubtitle(recipe: Recipe, hideCalories: boolean): string {
  const parts = [`${recipe.servings} ${recipe.servings === 1 ? 'serving' : 'servings'}`, `${recipe.ingredients.length} ${recipe.ingredients.length === 1 ? 'ingredient' : 'ingredients'}`];
  try {
    const n = computeRecipeNutrition(recipe).perServing;
    if (!hideCalories && n.energy_kcal !== undefined) parts.push(`${formatNumber(n.energy_kcal)} kcal`);
    if (n.protein_g !== undefined) parts.push(`${formatNumber(n.protein_g)} g protein`);
  } catch {
    parts.push('needs ingredients');
  }
  return parts.join(' · ');
}

export default function RecipesScreen() {
  const recipes = useRecipes();
  const profile = useProfile();
  const hideCalories = profile.data?.privacy.hideCalories ?? false;
  const list = recipes.data ?? [];

  return (
    <Screen testID="recipes-screen">
      <ScreenHeader
        title="Recipes"
        subtitle="Build a dish once, then log a serving in one tap."
        back
        right={<IconButton icon={Plus} variant="tonal" accessibilityLabel="New recipe" onPress={() => router.push('/recipes/new')} testID="new-recipe" />}
      />
      {recipes.isError ? (
        <ErrorState message="Your recipes could not be loaded." onRetry={() => void recipes.refetch()} />
      ) : recipes.isPending ? (
        <View style={styles.stack}>
          <Skeleton height={64} radius={16} />
          <Skeleton height={64} radius={16} />
        </View>
      ) : list.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="No recipes yet"
          message="Add the ingredients and how many servings it makes. FORM works out the nutrition per serving."
          actionLabel="Create a recipe"
          onAction={() => router.push('/recipes/new')}
          testID="recipes-empty"
        />
      ) : (
        <Card padded={false}>
          {list.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <Divider inset={SPACING.md} /> : null}
              <ListRow title={r.name} subtitle={recipeSubtitle(r, hideCalories)} icon={ChefHat} iconTone="progress" onPress={() => router.push(`/recipes/${r.id}`)} testID={`recipe-${r.id}`} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: SPACING.sm },
});
