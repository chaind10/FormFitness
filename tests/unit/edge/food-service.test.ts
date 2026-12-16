/**
 * @jest-environment node
 */
import type { FoodItem } from '@shared/food-model.ts';
import { createFoodService, dedupeFoods, type FoodCacheStore, parseCachedFoods, rankFoods } from '@shared/food-service.ts';
import { normalizeOffProduct } from '@shared/normalize-off.ts';

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;

function fakeFetch(routes: Record<string, Route>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl: typeof fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    if (!key) throw new TypeError(`unexpected request to ${url}`);
    return routes[key]!(url, init);
  };
  return { impl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const usdaFood = (fdcId: number, description: string, extra: Record<string, unknown> = {}) => ({
  fdcId,
  description,
  dataType: 'SR Legacy',
  foodNutrients: [
    { nutrientId: 1008, value: 89, unitName: 'KCAL' },
    { nutrientId: 1003, value: 1.1, unitName: 'G' },
  ],
  ...extra,
});

const offProduct = (code: string, name: string, extra: Record<string, unknown> = {}) => ({
  code,
  product_name: name,
  brands: 'Brand Co',
  nutriments: { 'energy-kcal_100g': 250, proteins_100g: 5 },
  ...extra,
});

const USDA = 'https://api.nal.usda.gov/fdc/v1';
const OFF = 'https://world.openfoodfacts.org';
const OFF_SEARCH = 'https://search.openfoodfacts.org/search';

function memoryCache(initial: FoodItem[] = []): FoodCacheStore & { items: Map<string, FoodItem> } {
  const items = new Map(initial.map((i) => [i.id, i]));
  return {
    items,
    get: async (ids) => ids.map((id) => items.get(id)).filter((x): x is FoodItem => Boolean(x)),
    getByBarcode: async (codes) => [...items.values()].find((i) => i.barcode && codes.includes(i.barcode)) ?? null,
    put: async (list) => list.forEach((i) => items.set(i.id, i)),
  };
}

describe('food search', () => {
  it('merges providers, ranks generic exact matches first and keeps the API key out of URLs', async () => {
    const { impl, calls } = fakeFetch({
      [`${USDA}/foods/search`]: () => json({ foods: [usdaFood(1, 'Bananas, raw'), usdaFood(2, 'BANANA')] }),
      [OFF_SEARCH]: () => json({ hits: [offProduct('3017620422003', 'Banana chips'), offProduct('5000159407236', 'Banana')] }),
    });
    const service = createFoodService({ fetch: impl, usdaApiKey: 'secret-key', offUserAgent: 'FORM-test/1.0' });
    const result = await service.search('banana');

    expect(result.sources).toEqual({ usda: 'ok', off: 'ok' });
    expect(result.items[0]).toMatchObject({ id: 'usda:2', name: 'Banana' });
    expect(result.items.map((i) => i.id)).toEqual(expect.arrayContaining(['usda:1', 'off:3017620422003']));
    for (const call of calls) expect(call.url).not.toContain('secret-key');
    const usdaCall = calls.find((c) => c.url.startsWith(USDA))!;
    expect((usdaCall.init.headers as Record<string, string>)['X-Api-Key']).toBe('secret-key');
    const offCall = calls.find((c) => c.url.startsWith(OFF_SEARCH))!;
    expect((offCall.init.headers as Record<string, string>)['User-Agent']).toBe('FORM-test/1.0');
  });

  it('reports USDA as unavailable without a key and still returns Open Food Facts results', async () => {
    const { impl, calls } = fakeFetch({ [OFF_SEARCH]: () => json({ hits: [offProduct('3017620422003', 'Hazelnut spread')] }) });
    const result = await createFoodService({ fetch: impl, offUserAgent: 'ua' }).search('hazelnut');
    expect(result.sources.usda).toBe('unavailable');
    expect(result.items).toHaveLength(1);
    expect(calls.some((c) => c.url.startsWith(USDA))).toBe(false);
  });

  it('survives one provider failing', async () => {
    const { impl } = fakeFetch({
      [`${USDA}/foods/search`]: () => json({ error: 'boom' }, 500),
      [OFF_SEARCH]: () => json({ hits: [offProduct('3017620422003', 'Oat milk')] }),
    });
    const result = await createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).search('oat milk');
    expect(result.sources).toEqual({ usda: 'error', off: 'ok' });
    expect(result.items).toHaveLength(1);
  });

  it('fails clearly when every provider is down', async () => {
    const { impl } = fakeFetch({
      [`${USDA}/foods/search`]: () => Promise.reject(new TypeError('offline')),
      [OFF_SEARCH]: () => json({}, 503),
    });
    await expect(createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).search('rice')).rejects.toMatchObject({
      status: 503,
      code: 'food_search_unavailable',
    });
  });

  it('tolerates malformed provider payloads', async () => {
    const { impl } = fakeFetch({
      [`${USDA}/foods/search`]: () => new Response('<html>not json</html>', { status: 200 }),
      [OFF_SEARCH]: () => json({ hits: [null, 42, { code: 'abc' }, offProduct('3017620422003', 'Real product')] }),
    });
    const result = await createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).search('product');
    expect(result.sources.usda).toBe('error');
    expect(result.items.map((i) => i.name)).toEqual(['Real product']);
  });
});

describe('barcode lookup', () => {
  it('rejects invalid barcodes without calling providers', async () => {
    const { impl, calls } = fakeFetch({});
    await expect(createFoodService({ fetch: impl, offUserAgent: 'ua' }).barcode('12345')).rejects.toMatchObject({ status: 400 });
    expect(calls).toHaveLength(0);
  });

  it('returns a cached product without network access', async () => {
    const cached = { ...productItem(), barcode: '3017620422003' };
    const { impl, calls } = fakeFetch({});
    const service = createFoodService({ fetch: impl, offUserAgent: 'ua', cache: memoryCache([cached]) });
    await expect(service.barcode('3017620422003')).resolves.toMatchObject({ id: 'off:3017620422003' });
    expect(calls).toHaveLength(0);
  });

  it('looks up Open Food Facts and caches the result', async () => {
    const cache = memoryCache();
    const { impl } = fakeFetch({
      [`${OFF}/api/v2/product/`]: () => json({ status: 1, product: offProduct('3017620422003', 'Hazelnut spread') }),
    });
    const item = await createFoodService({ fetch: impl, offUserAgent: 'ua', cache }).barcode('3017620422003');
    expect(item?.name).toBe('Hazelnut spread');
    expect(cache.items.has('off:3017620422003')).toBe(true);
  });

  it('falls back to USDA branded foods by GTIN', async () => {
    const { impl } = fakeFetch({
      [`${OFF}/api/v2/product/`]: () => json({ status: 0, status_verbose: 'product not found' }),
      [`${USDA}/foods/search`]: () =>
        json({
          foods: [
            usdaFood(9, 'OTHER BAR', { dataType: 'Branded', gtinUpc: '000000000000' }),
            usdaFood(10, 'PROTEIN BAR', { dataType: 'Branded', gtinUpc: '036000291452', brandOwner: 'ACME' }),
          ],
        }),
    });
    const item = await createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).barcode('036000291452');
    expect(item).toMatchObject({ id: 'usda:10', name: 'Protein Bar' });
  });

  it('returns null when nobody knows the product', async () => {
    const { impl } = fakeFetch({ [`${OFF}/api/v2/product/`]: () => json({ status: 0 }, 404) });
    await expect(createFoodService({ fetch: impl, offUserAgent: 'ua' }).barcode('3017620422003')).resolves.toBeNull();
  });
});

describe('food details', () => {
  it('validates ids strictly', async () => {
    const service = createFoodService({ fetch: fakeFetch({}).impl, usdaApiKey: 'k', offUserAgent: 'ua' });
    for (const id of ['usda:', 'usda:abc', 'usda:1/../../x', 'custom:1', 'off:123456789012345']) {
      await expect(service.details(id)).rejects.toMatchObject({ status: 400 });
    }
  });

  it('needs a USDA key for USDA foods', async () => {
    await expect(createFoodService({ fetch: fakeFetch({}).impl, offUserAgent: 'ua' }).details('usda:1')).rejects.toMatchObject({
      status: 503,
    });
  });

  it('loads USDA details with portions', async () => {
    const { impl } = fakeFetch({
      [`${USDA}/food/173944`]: () =>
        json({
          ...usdaFood(173944, 'Bananas, raw'),
          foodNutrients: [{ nutrient: { id: 1008, unitName: 'kcal' }, amount: 89 }],
          foodPortions: [{ gramWeight: 118, amount: 1, modifier: 'medium (7" to 7-7/8" long)' }],
        }),
    });
    const item = await createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).details('usda:173944');
    expect(item?.servings.some((s) => s.amount === 118)).toBe(true);
  });

  it('rejects a provider response for a different food', async () => {
    const { impl } = fakeFetch({ [`${USDA}/food/1`]: () => json(usdaFood(2, 'Something else')) });
    await expect(createFoodService({ fetch: impl, usdaApiKey: 'k', offUserAgent: 'ua' }).details('usda:1')).resolves.toBeNull();
  });
});

describe('ranking helpers', () => {
  const item = (id: string, name: string, extra: Partial<FoodItem> = {}): FoodItem => ({
    id,
    source: 'usda',
    sourceId: id,
    name,
    baseUnit: 'g',
    nutrientsPer100: {},
    servings: [{ id: '100g', label: '100 g', amount: 100 }],
    defaultServingId: '100g',
    ...extra,
  });

  it('prefers exact and prefix matches and penalises incomplete data', () => {
    const ranked = rankFoods(
      [item('a', 'Chicken soup with rice'), item('b', 'Rice, white, cooked', { isIncomplete: true }), item('c', 'Rice')],
      'rice',
    );
    expect(ranked.map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });

  it('treats regex characters in queries literally', () => {
    expect(() => rankFoods([item('a', 'Rice')], '(.*)+[')).not.toThrow();
  });

  it('removes duplicates by id and by name + brand', () => {
    const out = dedupeFoods([item('a', 'Oats'), item('a', 'Oats again'), item('b', 'OATS'), item('c', 'Oats', { brand: 'X' })]);
    expect(out.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('drops expired or invalid cache rows', () => {
    const now = Date.parse('2026-12-16T00:00:00Z');
    const rows = [
      { item: item('usda:1', 'Fresh'), fetched_at: '2026-12-10T00:00:00Z' },
      { item: item('usda:2', 'Stale'), fetched_at: '2026-01-01T00:00:00Z' },
      { item: { id: 'evil' }, fetched_at: '2026-12-10T00:00:00Z' },
      { item: item('usda:3', 'No date') },
      null,
    ];
    expect(parseCachedFoods(rows, 30 * 86400_000, now).map((i) => i.name)).toEqual(['Fresh']);
  });
});

function productItem(): FoodItem {
  return normalizeOffProduct(offProduct('3017620422003', 'Hazelnut spread'))!;
}
