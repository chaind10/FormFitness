/**
 * A small set of common whole foods available offline and without an account.
 *
 * Values are per 100 g and follow USDA FoodData Central (SR Legacy) entries, which are in the
 * public domain. Before each release, spot-check values against https://fdc.nal.usda.gov
 * (see docs/DATA_SOURCES.md). Unknown nutrients are omitted, never guessed.
 */
import { ATTRIBUTION, baseServing, type FoodItem, type Nutrients } from '@shared/food-model.ts';

type Row = [
  slug: string,
  name: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number | null,
  sugars: number | null,
  servings: [label: string, grams: number][],
  extra?: Nutrients,
];

const ROWS: Row[] = [
  ['egg', 'Egg, whole', 143, 12.6, 0.7, 9.5, 0, 0.4, [['1 large egg (50 g)', 50], ['1 medium egg (44 g)', 44]]],
  ['egg-white', 'Egg white', 52, 10.9, 0.7, 0.2, 0, 0.7, [['1 large egg white (33 g)', 33]]],
  ['chicken-breast', 'Chicken breast, skinless, roasted', 165, 31, 0, 3.6, 0, 0, [['3 oz (85 g)', 85]]],
  ['turkey-breast', 'Turkey breast, roasted', 147, 30.1, 0, 2.1, 0, 0, [['3 oz (85 g)', 85]]],
  ['ground-beef-90', 'Ground beef, 90% lean, cooked', 217, 26.6, 0, 11.7, 0, 0, [['3 oz (85 g)', 85]]],
  ['salmon', 'Salmon, Atlantic, cooked', 206, 22.1, 0, 12.4, 0, 0, [['3 oz (85 g)', 85]]],
  ['tuna-water', 'Tuna, light, canned in water, drained', 116, 25.5, 0, 0.8, 0, 0, [['1 can, drained (165 g)', 165]]],
  ['shrimp', 'Shrimp, cooked', 99, 24, 0.2, 0.3, 0, 0, [['3 oz (85 g)', 85]]],
  ['tofu-firm', 'Tofu, firm', 144, 17.3, 2.8, 8.7, 2.3, null, [['½ cup (126 g)', 126]]],
  ['greek-yogurt', 'Greek yogurt, plain, nonfat', 59, 10.2, 3.6, 0.4, 0, 3.2, [['1 container (170 g)', 170]]],
  ['milk-whole', 'Milk, whole', 61, 3.2, 4.8, 3.3, 0, 5.1, [['1 cup (244 g)', 244]]],
  ['milk-skim', 'Milk, skim', 34, 3.4, 5, 0.1, 0, 5.1, [['1 cup (245 g)', 245]]],
  ['cottage-cheese', 'Cottage cheese, 2% fat', 81, 10.5, 4.8, 2.3, 0, 4, [['½ cup (113 g)', 113]]],
  ['cheddar', 'Cheddar cheese', 403, 24.9, 1.3, 33.1, 0, 0.5, [['1 oz (28 g)', 28]]],
  ['mozzarella', 'Mozzarella, part-skim', 254, 24.3, 2.8, 15.9, 0, 1.1, [['1 oz (28 g)', 28]]],
  ['butter', 'Butter, salted', 717, 0.9, 0.1, 81.1, 0, 0.1, [['1 tbsp (14 g)', 14]]],
  ['olive-oil', 'Olive oil', 884, 0, 0, 100, 0, 0, [['1 tbsp (13.5 g)', 13.5], ['1 tsp (4.5 g)', 4.5]]],
  ['peanut-butter', 'Peanut butter, smooth', 588, 25.1, 20, 50.4, 6, 9.2, [['2 tbsp (32 g)', 32]]],
  ['almonds', 'Almonds', 579, 21.2, 21.6, 49.9, 12.5, 4.4, [['1 oz, about 23 almonds (28 g)', 28]]],
  ['walnuts', 'Walnuts', 654, 15.2, 13.7, 65.2, 6.7, 2.6, [['1 oz (28 g)', 28]]],
  ['chia-seeds', 'Chia seeds', 486, 16.5, 42.1, 30.7, 34.4, null, [['1 tbsp (12 g)', 12]]],
  ['oats', 'Oats, rolled, dry', 379, 13.2, 67.7, 6.5, 10.1, 1, [['½ cup (40 g)', 40]]],
  ['rice-white', 'Rice, white, cooked', 130, 2.7, 28.2, 0.3, 0.4, 0.1, [['1 cup (158 g)', 158]]],
  ['rice-brown', 'Rice, brown, cooked', 123, 2.7, 25.6, 1, 1.6, 0.2, [['1 cup (202 g)', 202]]],
  ['pasta', 'Pasta, cooked', 158, 5.8, 30.9, 0.9, 1.8, 0.6, [['1 cup (140 g)', 140]]],
  ['quinoa', 'Quinoa, cooked', 120, 4.4, 21.3, 1.9, 2.8, 0.9, [['1 cup (185 g)', 185]]],
  ['bread-whole-wheat', 'Bread, whole wheat', 252, 12.4, 42.7, 3.5, 6, 4.4, [['1 slice (32 g)', 32]]],
  ['bread-white', 'Bread, white', 266, 7.6, 50.6, 3.3, 2.4, 5.7, [['1 slice (25 g)', 25]]],
  ['tortilla-corn', 'Tortilla, corn', 218, 5.7, 44.6, 2.9, 6.3, 0.9, [['1 tortilla (26 g)', 26]]],
  ['potato', 'Potato, baked, with skin', 93, 2.5, 21.2, 0.1, 2.2, 1.2, [['1 medium (173 g)', 173]]],
  ['sweet-potato', 'Sweet potato, baked', 90, 2, 20.7, 0.2, 3.3, 6.5, [['1 medium (114 g)', 114]]],
  ['lentils', 'Lentils, cooked', 116, 9, 20.1, 0.4, 7.9, 1.8, [['½ cup (99 g)', 99]]],
  ['chickpeas', 'Chickpeas, cooked', 164, 8.9, 27.4, 2.6, 7.6, 4.8, [['½ cup (82 g)', 82]]],
  ['black-beans', 'Black beans, cooked', 132, 8.9, 23.7, 0.5, 8.7, 0.3, [['½ cup (86 g)', 86]]],
  ['hummus', 'Hummus', 166, 7.9, 14.3, 9.6, 6, 0.3, [['2 tbsp (30 g)', 30]]],
  ['banana', 'Banana', 89, 1.1, 22.8, 0.3, 2.6, 12.2, [['1 medium (118 g)', 118]]],
  ['apple', 'Apple, with skin', 52, 0.3, 13.8, 0.2, 2.4, 10.4, [['1 medium (182 g)', 182]]],
  ['orange', 'Orange', 47, 0.9, 11.8, 0.1, 2.4, 9.4, [['1 medium (131 g)', 131]]],
  ['strawberries', 'Strawberries', 32, 0.7, 7.7, 0.3, 2, 4.9, [['1 cup, halves (152 g)', 152]]],
  ['blueberries', 'Blueberries', 57, 0.7, 14.5, 0.3, 2.4, 10, [['1 cup (148 g)', 148]]],
  ['grapes', 'Grapes', 69, 0.7, 18.1, 0.2, 0.9, 15.5, [['1 cup (151 g)', 151]]],
  ['avocado', 'Avocado', 160, 2, 8.5, 14.7, 6.7, 0.7, [['½ avocado (68 g)', 68]]],
  ['mango', 'Mango', 60, 0.8, 15, 0.4, 1.6, 13.7, [['1 cup, pieces (165 g)', 165]]],
  ['watermelon', 'Watermelon', 30, 0.6, 7.6, 0.2, 0.4, 6.2, [['1 cup, diced (152 g)', 152]]],
  ['raisins', 'Raisins', 299, 3.1, 79.2, 0.5, 3.7, 59.2, [['¼ cup (40 g)', 40]]],
  ['broccoli', 'Broccoli, raw', 34, 2.8, 6.6, 0.4, 2.6, 1.7, [['1 cup, chopped (91 g)', 91]]],
  ['spinach', 'Spinach, raw', 23, 2.9, 3.6, 0.4, 2.2, 0.4, [['1 cup (30 g)', 30]]],
  ['carrot', 'Carrot, raw', 41, 0.9, 9.6, 0.2, 2.8, 4.7, [['1 medium (61 g)', 61]]],
  ['tomato', 'Tomato, raw', 18, 0.9, 3.9, 0.2, 1.2, 2.6, [['1 medium (123 g)', 123]]],
  ['cucumber', 'Cucumber, with peel', 15, 0.7, 3.6, 0.1, 0.5, 1.7, [['½ cup, sliced (52 g)', 52]]],
  ['bell-pepper', 'Bell pepper, red, raw', 31, 1, 6, 0.3, 2.1, 4.2, [['1 medium (119 g)', 119]]],
  ['onion', 'Onion, raw', 40, 1.1, 9.3, 0.1, 1.7, 4.2, [['1 medium (110 g)', 110]]],
  ['mushrooms', 'Mushrooms, white, raw', 22, 3.1, 3.3, 0.3, 1, 2, [['1 cup, pieces (70 g)', 70]]],
  ['green-beans', 'Green beans, raw', 31, 1.8, 7, 0.2, 2.7, 3.3, [['1 cup (100 g)', 100]]],
  ['honey', 'Honey', 304, 0.3, 82.4, 0, 0.2, 82.1, [['1 tbsp (21 g)', 21]]],
  ['sugar', 'Sugar, white', 387, 0, 100, 0, 0, 99.8, [['1 tsp (4 g)', 4]]],
  ['dark-chocolate', 'Dark chocolate, 70–85% cacao', 598, 7.8, 45.9, 42.6, 10.9, 24, [['1 oz (28 g)', 28]]],
  ['orange-juice', 'Orange juice', 45, 0.7, 10.4, 0.2, 0.2, 8.4, [['1 cup (248 g)', 248]]],
  ['coffee', 'Coffee, brewed, black', 1, 0.1, 0, 0, 0, 0, [['1 cup (237 g)', 237]], { caffeine_mg: 40 }],
];

function toFood([slug, name, kcal, protein, carbs, fat, fiber, sugars, servings, extra]: Row): FoodItem {
  const nutrientsPer100: Nutrients = { energy_kcal: kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, ...extra };
  if (fiber !== null) nutrientsPer100.fiber_g = fiber;
  if (sugars !== null) nutrientsPer100.sugars_g = sugars;
  const options = servings.map(([label, amount], i) => ({ id: `portion-${i + 1}`, label, amount }));
  return {
    id: `bundled:${slug}`,
    source: 'bundled',
    sourceId: slug,
    name,
    baseUnit: 'g',
    nutrientsPer100,
    servings: [...options, baseServing('g')],
    defaultServingId: options[0]?.id ?? '100g',
    attribution: ATTRIBUTION.bundled,
  };
}

export const REFERENCE_FOODS: readonly FoodItem[] = ROWS.map(toFood);
