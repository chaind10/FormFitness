/**
 * Picks an illustration for a food from its name. FORM draws its own food pictures instead of
 * showing photos: no photo licensing, nothing to download, and the same look offline.
 *
 * The head noun of a name decides the picture. In everyday names it is the last word ("chicken rice
 * bowl" is a bowl, "banana bread" is bread). Database names put it first, before a comma ("Milk,
 * chocolate, reduced fat" is milk), so the first comma part is read first.
 */

export const FOOD_ART_KINDS = [
  'banana',
  'apple',
  'berries',
  'citrus',
  'greens',
  'grainBowl',
  'oats',
  'chicken',
  'meat',
  'fish',
  'egg',
  'bread',
  'pasta',
  'milk',
  'cheese',
  'drink',
  'coffee',
  'nuts',
  'sweet',
  'potato',
  'pizza',
  'soup',
  'beans',
  'plate',
] as const;

export type FoodArtKind = (typeof FOOD_ART_KINDS)[number];

/**
 * Words and phrases for each picture. Singular forms; simple plurals match too. The plate also
 * stands for foods that are not dishes (oils, sauces, sugar), so "Oil, olive, salad or cooking"
 * stops at "Oil" instead of reaching "salad".
 */
const KEYWORDS: Record<FoodArtKind, readonly string[]> = {
  banana: ['banana', 'plantain'],
  apple: ['apple', 'pear', 'peach', 'plum', 'apricot', 'mango', 'kiwi', 'melon', 'watermelon', 'pineapple', 'fruit', 'nectarine', 'papaya', 'fig', 'date', 'pomegranate', 'coconut', 'fruit salad'],
  berries: ['berry', 'strawberry', 'blueberry', 'raspberry', 'blackberry', 'cranberry', 'cherry', 'grape'],
  citrus: ['orange', 'lemon', 'grapefruit', 'mandarin', 'clementine', 'tangerine', 'satsuma'],
  greens: [
    'salad',
    'lettuce',
    'spinach',
    'kale',
    'broccoli',
    'cabbage',
    'cucumber',
    'zucchini',
    'courgette',
    'vegetable',
    'veggie',
    'asparagus',
    'celery',
    'carrot',
    'tomato',
    'pea',
    'green bean',
    'avocado',
    'cauliflower',
    'pepper',
    'onion',
    'mushroom',
    'eggplant',
    'aubergine',
    'corn',
  ],
  grainBowl: ['bowl', 'rice', 'quinoa', 'couscous', 'burrito', 'poke', 'risotto', 'paella', 'bulgur', 'barley', 'fried rice', 'buddha bowl'],
  oats: ['oat', 'oatmeal', 'porridge', 'granola', 'muesli', 'cereal', 'bran', 'cornflake', 'corn flake'],
  chicken: ['chicken', 'turkey', 'poultry', 'duck'],
  meat: ['beef', 'steak', 'pork', 'lamb', 'ham', 'bacon', 'sausage', 'mince', 'veal', 'venison', 'jerky', 'meatball', 'salami', 'pepperoni', 'chorizo', 'brisket', 'rib', 'meat'],
  fish: ['fish', 'salmon', 'tuna', 'cod', 'shrimp', 'prawn', 'sardine', 'mackerel', 'trout', 'tilapia', 'sushi', 'crab', 'lobster', 'seafood', 'anchovy', 'halibut', 'haddock'],
  egg: ['egg', 'omelet', 'omelette', 'frittata', 'quiche'],
  bread: ['bread', 'toast', 'bagel', 'sandwich', 'wrap', 'tortilla', 'pita', 'croissant', 'bun', 'burger', 'hamburger', 'cracker', 'pancake', 'waffle', 'baguette', 'sourdough', 'naan', 'rice cake'],
  pasta: ['pasta', 'spaghetti', 'noodle', 'macaroni', 'penne', 'lasagna', 'lasagne', 'fusilli', 'linguine', 'udon', 'gnocchi', 'ravioli', 'tortellini'],
  milk: ['milk', 'yogurt', 'yoghurt', 'kefir', 'skyr', 'quark'],
  cheese: ['cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta', 'brie', 'halloumi', 'gouda', 'ricotta'],
  drink: [
    'juice',
    'smoothie',
    'shake',
    'milkshake',
    'soda',
    'cola',
    'lemonade',
    'kombucha',
    'whey',
    'beer',
    'wine',
    'cocktail',
    'drink',
    'water',
    'sports drink',
    'energy drink',
    'protein shake',
  ],
  coffee: ['coffee', 'espresso', 'latte', 'cappuccino', 'americano', 'mocha', 'tea', 'matcha', 'chai', 'flat white'],
  nuts: ['nut', 'almond', 'peanut', 'walnut', 'cashew', 'pistachio', 'pecan', 'hazelnut', 'seed', 'trail mix', 'peanut butter', 'almond butter'],
  sweet: [
    'cake',
    'cookie',
    'biscuit',
    'chocolate',
    'candy',
    'donut',
    'doughnut',
    'brownie',
    'dessert',
    'pastry',
    'muffin',
    'cupcake',
    'pudding',
    'gummy',
    'bar',
    'ice cream',
    'sweet',
  ],
  potato: ['potato', 'fries', 'chip', 'hash brown', 'yam', 'sweet potato'],
  pizza: ['pizza'],
  soup: ['soup', 'stew', 'chili', 'chilli', 'broth', 'curry', 'ramen', 'pho', 'chowder', 'bisque'],
  beans: ['bean', 'lentil', 'chickpea', 'hummus', 'houmous', 'tofu', 'tempeh', 'edamame', 'dal', 'dhal'],
  plate: ['oil', 'butter', 'margarine', 'sauce', 'dressing', 'spice', 'salt', 'sugar', 'syrup', 'honey', 'jam', 'ketchup', 'mayonnaise', 'mustard', 'vinegar', 'seasoning', 'gravy'],
};

interface Keyword {
  kind: FoodArtKind;
  words: readonly string[];
}

const KEYWORD_LIST: readonly Keyword[] = FOOD_ART_KINDS.flatMap((kind) =>
  KEYWORDS[kind].map((phrase) => ({ kind, words: phrase.split(' ') })),
);

/** Lowercase words with accents and punctuation removed: "Crème brûlée" → ["creme", "brulee"]. */
function wordsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
}

/** "egg" matches "eggs", "potato" matches "potatoes", "berry" matches "berries". */
function sameWord(word: string, keyword: string): boolean {
  if (word === keyword || word === `${keyword}s` || word === `${keyword}es`) return true;
  return keyword.endsWith('y') && word === `${keyword.slice(0, -1)}ies`;
}

/** The kind whose phrase ends last in the words; a longer phrase wins a tie ("green beans"). */
function lastMatch(words: readonly string[]): FoodArtKind | null {
  let best: { kind: FoodArtKind; end: number; length: number } | null = null;
  for (const { kind, words: phrase } of KEYWORD_LIST) {
    for (let start = 0; start + phrase.length <= words.length; start += 1) {
      if (!phrase.every((w, i) => sameWord(words[start + i]!, w))) continue;
      const end = start + phrase.length;
      if (!best || end > best.end || (end === best.end && phrase.length > best.length)) best = { kind, end, length: phrase.length };
    }
  }
  return best?.kind ?? null;
}

/** The picture for a food, from its name. Anything unrecognised gets a plate. */
export function foodArtFor(name: string | null | undefined): FoodArtKind {
  if (!name) return 'plate';
  const parts = name.slice(0, 200).split(',');
  // "Chicken rice bowl" has no comma: the whole name is one part, read for its last match.
  for (const part of parts) {
    const kind = lastMatch(wordsOf(part));
    if (kind) return kind;
  }
  return 'plate';
}

/** A picture for a meal with nothing logged yet, from the meal's usual food. */
const MEAL_ART: Record<string, FoodArtKind> = {
  breakfast: 'oats',
  lunch: 'grainBowl',
  dinner: 'plate',
  snacks: 'apple',
  snack: 'apple',
};

/**
 * The picture for a meal: the food with the most calories in it (the first, when none list
 * calories), or the meal's usual food when it is empty.
 */
export function mealArtFor(mealKey: string, foods: readonly { name: string; kcal?: number }[]): FoodArtKind {
  if (foods.length === 0) return Object.hasOwn(MEAL_ART, mealKey) ? MEAL_ART[mealKey]! : 'plate';
  let main = foods[0]!;
  for (const food of foods) if ((food.kcal ?? -1) > (main.kcal ?? -1)) main = food;
  return foodArtFor(main.name);
}
