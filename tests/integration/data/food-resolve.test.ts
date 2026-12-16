/**
 * Turning a food id from a link or route into a food. Ids are never trusted, provider data is
 * re-checked even from the local cache, and the app keeps working offline.
 */
import { foodDetails, lookupBarcode, searchRemoteFoods } from '@/features/nutrition/food-search';
import { createNutritionRepository } from '@/features/nutrition/repository';
import type { CustomFoodInput } from '@/features/nutrition/schemas';
import { resolveFood } from '@/features/nutrition/resolve';
import type { Repositories } from '@/services/data/DataProvider';

import { createTestContext } from '../../helpers/db';

const mockInvoke = jest.fn();
let mockConnected = true;
jest.mock('@/services/supabase/client', () => ({
  getSupabase: () => (mockConnected ? { functions: { invoke: (name: string, options: unknown) => mockInvoke(name, options) } } : null),
}));

const OFF_ID = 'off:3017620422003';

const remoteFood = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: OFF_ID,
  source: 'off',
  sourceId: '3017620422003',
  name: 'Hazelnut spread',
  brand: 'Example',
  baseUnit: 'g',
  nutrientsPer100: { energy_kcal: 539, protein_g: 6.3, fat_g: 30.9 },
  servings: [{ id: '15g', label: '1 tbsp (15 g)', amount: 15 }],
  defaultServingId: '15g',
  ...extra,
});

const httpError = (status: number) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'x', context: new Response(null, { status }) } });

async function repos() {
  const { ctx } = await createTestContext();
  const nutrition = createNutritionRepository(ctx);
  return { nutrition } as unknown as Repositories;
}

beforeEach(() => {
  mockConnected = true;
  mockInvoke.mockResolvedValue({ data: { item: remoteFood() }, error: null });
});

describe('resolveFood', () => {
  it.each([
    '',
    'off',
    'off:',
    'evil:123',
    'OFF:123',
    'off:../../secrets',
    'off:123 456',
    `off:${'1'.repeat(65)}`,
    'custom:a/b',
    'recipe:%2e%2e',
    'javascript:alert(1)',
  ])('treats the id %p as not found without looking anything up', async (id) => {
    const r = await repos();
    expect(await resolveFood(r, id)).toEqual({ item: null, origin: 'none', status: 'not_found' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('finds bundled reference foods on the device', async () => {
    const result = await resolveFood(await repos(), 'bundled:egg');
    expect(result).toMatchObject({ origin: 'local', status: 'local', item: { id: 'bundled:egg', name: 'Egg, whole' } });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('returns no item for an unknown bundled food', async () => {
    expect(await resolveFood(await repos(), 'bundled:unicorn')).toMatchObject({ item: null, origin: 'local' });
  });

  it('finds the person’s own custom foods, and only by a real id', async () => {
    const r = await repos();
    const input: CustomFoodInput = {
      name: 'Overnight oats',
      brand: null,
      barcode: null,
      baseUnit: 'g',
      servingLabel: '1 jar',
      servingAmount: 250,
      energyKcal: 300,
      proteinG: 15,
      carbsG: 40,
      fatG: 8,
      fiberG: null,
      sugarsG: null,
      saturatedFatG: null,
      sodiumMg: null,
    };
    const saved = await r.nutrition.customFoods.save(input);
    expect(await resolveFood(r, `custom:${saved.id}`)).toMatchObject({ origin: 'local', item: { name: 'Overnight oats' } });
    expect((await resolveFood(r, 'custom:00000000-0000-4000-8000-0000000000ff')).item).toBeNull();
  });

  it('finds recipes as foods', async () => {
    const r = await repos();
    const recipe = await r.nutrition.recipes.save({
      name: 'Egg scramble',
      servings: 2,
      cookedWeightG: null,
      instructions: null,
      ingredients: [{ food: { foodId: 'bundled:egg', source: 'bundled', name: 'Egg, whole', brand: null, baseUnit: 'g', nutrientsPer100: { energy_kcal: 143, protein_g: 12.6 }, servingId: 'portion-1', servingLabel: '1 large egg (50 g)', servingAmount: 50, imageUrl: null }, quantity: 4, amount: 200 }],
    });
    const result = await resolveFood(r, `recipe:${recipe.id}`);
    expect(result).toMatchObject({ origin: 'local', item: { name: 'Egg scramble' } });
  });

  it('looks provider foods up and remembers them for offline use', async () => {
    const r = await repos();
    const result = await resolveFood(r, OFF_ID);
    expect(result).toMatchObject({ origin: 'remote', status: 'ok', item: { id: OFF_ID, name: 'Hazelnut spread' } });
    expect(mockInvoke).toHaveBeenCalledWith('foods', { body: { action: 'details', id: OFF_ID } });
    // Cached in the background.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await r.nutrition.foodCache.get(OFF_ID)).toMatchObject({ id: OFF_ID });
  });

  it('falls back to the cached copy when offline, and says it may be out of date', async () => {
    const r = await repos();
    await r.nutrition.foodCache.remember([remoteFood() as never]);
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request' } });
    expect(await resolveFood(r, OFF_ID)).toMatchObject({ origin: 'cache', status: 'offline', item: { id: OFF_ID } });
  });

  it('reports offline with nothing cached', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request' } });
    expect(await resolveFood(await repos(), OFF_ID)).toEqual({ item: null, origin: 'none', status: 'offline' });
  });

  it('re-checks cached provider data instead of trusting it', async () => {
    const r = await repos();
    await r.nutrition.foodCache.remember([remoteFood({ name: '\u202eHazelnut\u200b spread' }) as never]);
    mockConnected = false;
    const result = await resolveFood(r, OFF_ID);
    expect(result.item?.name).toBe('Hazelnut spread');
  });

  it('does not accept a provider reply for a different shape of food', async () => {
    mockInvoke.mockResolvedValue({ data: { item: { id: OFF_ID, name: 'x' } }, error: null });
    expect(await resolveFood(await repos(), OFF_ID)).toMatchObject({ item: null, origin: 'none', status: 'ok' });
  });
});

describe('food lookups', () => {
  it.each([
    [404, 'not_found'],
    [429, 'rate_limited'],
    [500, 'unavailable'],
    [502, 'unavailable'],
  ])('reports HTTP %p as %s', async (status, expected) => {
    mockInvoke.mockResolvedValue(httpError(status));
    expect(await foodDetails(OFF_ID)).toEqual({ item: null, status: expected });
  });

  it('reports a lookup that throws as unavailable', async () => {
    mockInvoke.mockRejectedValue(new Error('unexpected'));
    expect(await foodDetails(OFF_ID)).toEqual({ item: null, status: 'unavailable' });
  });

  it('works on the device alone when there is no server', async () => {
    mockConnected = false;
    expect(await foodDetails(OFF_ID)).toEqual({ item: null, status: 'local' });
    expect(await searchRemoteFoods('oats')).toEqual({ items: [], status: 'local' });
  });

  it.each(['usda:abc', 'custom:1', 'off:', 'usda:123456789012345'])('only asks the server about provider ids (%p)', async (id) => {
    expect(await foodDetails(id)).toEqual({ item: null, status: 'not_found' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('searches with a trimmed, capped query', async () => {
    mockInvoke.mockResolvedValue({ data: { items: [remoteFood()] }, error: null });
    const result = await searchRemoteFoods(`  ${'a'.repeat(200)}  `, 2);
    expect(result.items).toHaveLength(1);
    expect(mockInvoke).toHaveBeenCalledWith('foods', { body: { action: 'search', query: 'a'.repeat(80), page: 2 } });
  });

  it.each(['', ' ', 'a', ' a '])('does not search for less than two characters (%p)', async (query) => {
    expect(await searchRemoteFoods(query)).toEqual({ items: [], status: 'ok' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('drops malformed search results and caps the list', async () => {
    const items = [remoteFood(), { id: 'evil:1', name: 'x' }, null, 'junk', ...Array.from({ length: 100 }, (_, i) => remoteFood({ id: `off:${i + 1}`, sourceId: String(i + 1) }))];
    mockInvoke.mockResolvedValue({ data: { items }, error: null });
    const result = await searchRemoteFoods('spread');
    expect(result.items.length).toBeLessThanOrEqual(60);
    expect(result.items.every((f) => /^off:\d+$/.test(f.id))).toBe(true);
  });

  it('treats a reply without a list as no results', async () => {
    mockInvoke.mockResolvedValue({ data: { items: 'nope' }, error: null });
    expect(await searchRemoteFoods('spread')).toEqual({ items: [], status: 'ok' });
  });

  it('only looks up barcodes that could be real', async () => {
    expect(await lookupBarcode('not a code')).toEqual({ item: null, status: 'not_found' });
    expect(await lookupBarcode('1'.repeat(20))).toEqual({ item: null, status: 'not_found' });
    expect(mockInvoke).not.toHaveBeenCalled();
    await lookupBarcode(' 3017620422003 ');
    expect(mockInvoke).toHaveBeenCalledWith('foods', { body: { action: 'barcode', barcode: '3017620422003' } });
  });
});
