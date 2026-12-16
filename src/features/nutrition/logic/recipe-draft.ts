/**
 * Editing state for the recipe builder. Ingredients keep a snapshot of each food, like diary
 * entries, so later changes to a food never silently change a saved recipe.
 */
import type { RecipeDraft } from '@/features/nutrition/repository';
import { NUTRITION_LIMITS } from '@/features/nutrition/repository';
import { computeEntry, computeRecipeNutrition, type RecipeNutrition } from '@/features/nutrition/logic/nutrients';
import type { FoodSnapshot, Recipe } from '@/features/nutrition/types';
import { InputRangeError } from '@/utils/errors';

export function emptyRecipeDraft(): RecipeDraft {
  return { name: '', servings: 1, cookedWeightG: null, instructions: null, ingredients: [] };
}

export function recipeToDraft(recipe: Recipe): RecipeDraft {
  return {
    name: recipe.name,
    servings: recipe.servings,
    cookedWeightG: recipe.cookedWeightG,
    instructions: recipe.instructions,
    ingredients: recipe.ingredients.map((i) => ({ food: i.food, quantity: i.quantity, amount: i.amount })),
  };
}

/** Adds an ingredient. Throws a RangeError for an invalid amount or when the recipe is full. */
export function addIngredient(draft: RecipeDraft, food: FoodSnapshot, quantity: number): RecipeDraft {
  if (draft.ingredients.length >= NUTRITION_LIMITS.maxRecipeIngredients) {
    throw new InputRangeError(`A recipe can have up to ${NUTRITION_LIMITS.maxRecipeIngredients} ingredients.`);
  }
  const { amount } = computeEntry(food, quantity);
  return { ...draft, ingredients: [...draft.ingredients, { food, quantity, amount }] };
}

export function setIngredientQuantity(draft: RecipeDraft, index: number, quantity: number): RecipeDraft {
  const current = draft.ingredients[index];
  if (!current) return draft;
  const { amount } = computeEntry(current.food, quantity);
  const ingredients = draft.ingredients.slice();
  ingredients[index] = { ...current, quantity, amount };
  return { ...draft, ingredients };
}

export function removeIngredient(draft: RecipeDraft, index: number): RecipeDraft {
  if (index < 0 || index >= draft.ingredients.length) return draft;
  return { ...draft, ingredients: draft.ingredients.filter((_, i) => i !== index) };
}

export function sameRecipeDraft(a: RecipeDraft, b: RecipeDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Nutrition of the recipe as it stands, or null while it can't be computed yet. */
export function recipePreview(draft: RecipeDraft): RecipeNutrition | null {
  if (draft.ingredients.length === 0) return null;
  try {
    return computeRecipeNutrition({
      servings: draft.servings,
      cookedWeightG: draft.cookedWeightG,
      ingredients: draft.ingredients.map((i, index) => ({ ...i, id: String(index) })),
    });
  } catch {
    return null;
  }
}
