/**
 * Picking a drawn picture for a food from its name: the head noun decides, in everyday names
 * ("chicken rice bowl") and in database names ("Milk, chocolate, reduced fat").
 */
import { FOOD_ART_KINDS, foodArtFor, mealArtFor } from '@/features/nutrition/art/food-art';

describe('foodArtFor', () => {
  it.each([
    ['Banana', 'banana'],
    ['Bananas, raw', 'banana'],
    ['Apples, raw, with skin', 'apple'],
    ['Strawberries', 'berries'],
    ['Orange', 'citrus'],
    ['Chicken breast', 'chicken'],
    ['Chicken, broilers or fryers, breast, meat only, cooked, roasted', 'chicken'],
    ['Sirloin steak', 'meat'],
    ['Salmon fillet', 'fish'],
    ['Scrambled eggs', 'egg'],
    ['Egg, whole, raw, fresh', 'egg'],
    ['Sourdough bread', 'bread'],
    ['Spaghetti bolognese', 'pasta'],
    ['Greek yogurt', 'milk'],
    ['Cheddar cheese', 'cheese'],
    ['Black coffee', 'coffee'],
    ['Almonds', 'nuts'],
    ['Dark chocolate', 'sweet'],
    ['Baked potato', 'potato'],
    ['Margherita pizza', 'pizza'],
    ['Lentil soup', 'soup'],
    ['Chickpeas', 'beans'],
    ['Rolled oats', 'oats'],
    ['Caesar salad', 'greens'],
  ])('draws %p as %p', (name, kind) => {
    expect(foodArtFor(name)).toBe(kind);
  });

  it.each([
    ['Chicken rice bowl', 'grainBowl'],
    ['Banana bread', 'bread'],
    ['Apple juice', 'drink'],
    ['Chocolate milk', 'milk'],
    ['Milk chocolate', 'sweet'],
    ['Peanut butter', 'nuts'],
    ['Chicken noodle soup', 'soup'],
    ['Granola bar', 'sweet'],
    ['Whey protein', 'drink'],
    ['Sweet potato', 'potato'],
    ['Green beans', 'greens'],
    ['Egg fried rice', 'grainBowl'],
    ['Avocado toast', 'bread'],
    ['Strawberry yogurt', 'milk'],
    ['Ice cream', 'sweet'],
    ['Rice cakes', 'bread'],
    ['Fruit salad', 'apple'],
  ])('reads the head noun of %p', (name, kind) => {
    expect(foodArtFor(name)).toBe(kind);
  });

  it('reads the first part of a database name before the rest', () => {
    expect(foodArtFor('Milk, chocolate, reduced fat')).toBe('milk');
    expect(foodArtFor('Bread, banana')).toBe('bread');
    expect(foodArtFor('Beverages, coffee, brewed')).toBe('coffee');
  });

  it('gives oils, sauces and sugar a plate instead of reaching later words', () => {
    expect(foodArtFor('Oil, olive, salad or cooking')).toBe('plate');
    expect(foodArtFor('Salad dressing')).toBe('plate');
    expect(foodArtFor('Sugar')).toBe('plate');
  });

  it('matches plurals and ignores case, accents and punctuation', () => {
    expect(foodArtFor('POTATOES')).toBe('potato');
    expect(foodArtFor('blueberries!!')).toBe('berries');
    expect(foodArtFor('Café latte')).toBe('coffee');
    expect(foodArtFor('Crème brûlée cake')).toBe('sweet');
  });

  it('does not match part of a word', () => {
    // "pea" is not in "peanut", "egg" is not in "eggnog", "ham" is not in "hamper".
    expect(foodArtFor('Eggnog')).toBe('plate');
    expect(foodArtFor('Hamper')).toBe('plate');
    expect(foodArtFor('Peanuts')).toBe('nuts');
    expect(foodArtFor('Barley')).toBe('grainBowl');
  });

  it('gives anything it does not know a plate', () => {
    for (const name of ['', '   ', 'Xyzzy', '12345', '🍕', 'Ω', null, undefined]) expect(foodArtFor(name)).toBe('plate');
  });

  it('copes with very long names', () => {
    expect(foodArtFor(`${'very '.repeat(5000)}long banana`)).toBe('plate');
    expect(foodArtFor(`Banana ${'x'.repeat(10_000)}`)).toBe('banana');
  });

  it('only returns kinds that have a drawing', () => {
    for (const name of ['Banana', 'Chicken rice bowl', 'Oil', 'Unknown']) expect(FOOD_ART_KINDS).toContain(foodArtFor(name));
  });
});

describe('mealArtFor', () => {
  it('draws the food with the most calories', () => {
    expect(
      mealArtFor('breakfast', [
        { name: 'Black coffee', kcal: 2 },
        { name: 'Rolled oats', kcal: 300 },
        { name: 'Banana', kcal: 105 },
      ]),
    ).toBe('oats');
  });

  it('uses the first food when none list calories', () => {
    expect(mealArtFor('lunch', [{ name: 'Banana' }, { name: 'Salmon' }])).toBe('banana');
  });

  it('prefers a food that lists calories over one that does not', () => {
    expect(mealArtFor('lunch', [{ name: 'Banana' }, { name: 'Salmon', kcal: 0 }])).toBe('fish');
  });

  it("uses the meal's usual food when it is empty", () => {
    expect(mealArtFor('breakfast', [])).toBe('oats');
    expect(mealArtFor('lunch', [])).toBe('grainBowl');
    expect(mealArtFor('dinner', [])).toBe('plate');
    expect(mealArtFor('snacks', [])).toBe('apple');
    expect(mealArtFor('second_breakfast', [])).toBe('plate');
    expect(mealArtFor('__proto__', [])).toBe('plate');
  });
});
