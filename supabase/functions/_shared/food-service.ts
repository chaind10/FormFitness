/**
 * Food lookup across providers, normalised to FORM's FoodItem model.
 *   - USDA FoodData Central: generic foods (Foundation, SR Legacy, Survey/FNDDS) and US branded
 *     foods as a barcode fallback. The API key stays on the server.
 *   - Open Food Facts: packaged products worldwide and barcodes.
 * Providers are called in parallel with timeouts; one provider failing never breaks the other.
 */

import type { FoodItem } from './food-model.ts';
import { normalizeBarcode } from './gtin.ts';
import { fetchWithTimeout, HttpError, isRecord, type Logger, silentLogger } from './http.ts';
import { normalizeOffProductResponse, normalizeOffSearchResponse } from './normalize-off.ts';
import { normalizeUsdaFoodDetail, normalizeUsdaSearchResponse } from './normalize-usda.ts';

export type ProviderStatus = 'ok' | 'unavailable' | 'error';

export interface FoodSearchResult {
  items: FoodItem[];
  sources: { usda: ProviderStatus; off: ProviderStatus };
}

export interface FoodCacheStore {
  get(ids: readonly string[]): Promise<FoodItem[]>;
  getByBarcode(barcodes: readonly string[]): Promise<FoodItem | null>;
  put(items: readonly FoodItem[]): Promise<void>;
}

export interface FoodServiceConfig {
  fetch: typeof fetch;
  /** Absent → USDA is reported as unavailable (never fall back to a shared demo key in production). */
  usdaApiKey?: string;
  /** Open Food Facts asks every app to identify itself: "AppName/Version (contact)". */
  offUserAgent: string;
  usdaBaseUrl?: string;
  offBaseUrl?: string;
  offSearchUrl?: string;
  timeoutMs?: number;
  cache?: FoodCacheStore;
  logger?: Logger;
}

export const FOOD_ID_RE = /^(usda|off):(\d{1,14})$/;

const USDA_GENERIC_TYPES = ['Foundation', 'SR Legacy', 'Survey (FNDDS)'];
const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'nutrition_data_per',
  'nutriments',
  'image_front_small_url',
  'image_front_url',
].join(',');

export function normalizeQueryKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Relevance: exact and prefix matches first, generic foods before branded at equal relevance. */
export function rankFoods(items: readonly FoodItem[], query: string): FoodItem[] {
  const q = normalizeQueryKey(query);
  const tokens = q.split(' ').filter(Boolean);
  const score = (item: FoodItem): number => {
    const name = normalizeQueryKey(item.name);
    const brand = normalizeQueryKey(item.brand ?? '');
    let s = 0;
    if (name === q) s += 100;
    else if (name.startsWith(q)) s += 60;
    else if (name.includes(q)) s += 40;
    for (const t of tokens) {
      if (new RegExp(`\\b${t}`).test(name)) s += 10;
      else if (brand.includes(t)) s += 5;
    }
    if (item.source === 'usda' && !item.brand) s += 8;
    if (item.isIncomplete) s -= 30;
    s -= Math.min(name.length, 120) / 20;
    return s;
  };
  return items
    .map((item, index) => ({ item, index, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .map((x) => x.item);
}

/** Removes duplicates by id and by (name, brand), keeping the first (higher ranked) occurrence. */
export function dedupeFoods(items: readonly FoodItem[]): FoodItem[] {
  const ids = new Set<string>();
  const keys = new Set<string>();
  const out: FoodItem[] = [];
  for (const item of items) {
    const key = `${normalizeQueryKey(item.name)}|${normalizeQueryKey(item.brand ?? '')}`;
    if (ids.has(item.id) || keys.has(key)) continue;
    ids.add(item.id);
    keys.add(key);
    out.push(item);
  }
  return out;
}

export function createFoodService(config: FoodServiceConfig) {
  const timeoutMs = config.timeoutMs ?? 6000;
  const usdaBase = (config.usdaBaseUrl ?? 'https://api.nal.usda.gov/fdc/v1').replace(/\/+$/, '');
  const offBase = (config.offBaseUrl ?? 'https://world.openfoodfacts.org').replace(/\/+$/, '');
  const offSearch = config.offSearchUrl ?? 'https://search.openfoodfacts.org/search';
  const logger = config.logger ?? silentLogger;
  const offHeaders = { 'User-Agent': config.offUserAgent, Accept: 'application/json' };

  async function getJson(url: string, init: RequestInit = {}): Promise<unknown | null> {
    const res = await fetchWithTimeout(config.fetch, url, { ...init, timeoutMs });
    if (res.status === 404) {
      await res.text().catch(() => '');
      return null;
    }
    if (!res.ok) {
      await res.text().catch(() => '');
      throw new HttpError(502, 'upstream_error', 'The food database returned an error.');
    }
    try {
      return (await res.json()) as unknown;
    } catch {
      throw new HttpError(502, 'upstream_error', 'The food database returned an unexpected response.');
    }
  }

  async function usdaSearch(query: string, pageSize: number, page: number, dataType: string[]): Promise<FoodItem[]> {
    const json = await getJson(`${usdaBase}/foods/search`, {
      method: 'POST',
      headers: { 'X-Api-Key': config.usdaApiKey ?? '', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, dataType, pageSize, pageNumber: page }),
    });
    return normalizeUsdaSearchResponse(json);
  }

  async function offTextSearch(query: string, pageSize: number, page: number): Promise<FoodItem[]> {
    const params = new URLSearchParams({ q: query, page: String(page), page_size: String(pageSize), fields: OFF_FIELDS });
    const json = await getJson(`${offSearch}?${params.toString()}`, { method: 'GET', headers: offHeaders });
    return normalizeOffSearchResponse(json);
  }

  async function cachePut(items: readonly FoodItem[]): Promise<void> {
    if (!config.cache || items.length === 0) return;
    try {
      await config.cache.put(items);
    } catch {
      logger.error('food_cache_write_failed', { count: items.length });
    }
  }

  return {
    async search(query: string, options: { page?: number; pageSize?: number } = {}): Promise<FoodSearchResult> {
      const page = options.page ?? 1;
      const pageSize = options.pageSize ?? 20;
      const usdaEnabled = Boolean(config.usdaApiKey);

      const [usda, off] = await Promise.allSettled([
        usdaEnabled ? usdaSearch(query, pageSize, page, USDA_GENERIC_TYPES) : Promise.resolve<FoodItem[]>([]),
        offTextSearch(query, pageSize, page),
      ]);
      const sources = {
        usda: (usdaEnabled ? (usda.status === 'fulfilled' ? 'ok' : 'error') : 'unavailable') as ProviderStatus,
        off: (off.status === 'fulfilled' ? 'ok' : 'error') as ProviderStatus,
      };
      if (sources.usda === 'error') logger.error('usda_search_failed');
      if (sources.off === 'error') logger.error('off_search_failed');
      if (sources.usda !== 'ok' && sources.off !== 'ok') {
        throw new HttpError(503, 'food_search_unavailable', 'Food search is unavailable right now. Try again shortly.');
      }
      const all = [...(usda.status === 'fulfilled' ? usda.value : []), ...(off.status === 'fulfilled' ? off.value : [])];
      return { items: dedupeFoods(rankFoods(all, query)).slice(0, 40), sources };
    },

    async barcode(raw: string): Promise<FoodItem | null> {
      const normalized = normalizeBarcode(raw);
      if (!normalized) throw new HttpError(400, 'invalid_barcode', 'That barcode is not valid.');

      if (config.cache) {
        const cached = await config.cache.getByBarcode(normalized.candidates).catch(() => null);
        if (cached) return cached;
      }

      for (const code of normalized.candidates) {
        const json = await getJson(`${offBase}/api/v2/product/${code}?fields=${OFF_FIELDS}`, {
          method: 'GET',
          headers: offHeaders,
        }).catch((error: unknown) => {
          logger.error('off_barcode_failed');
          if (error instanceof HttpError) return null;
          throw error;
        });
        const item = normalizeOffProductResponse(json);
        if (item) {
          await cachePut([item]);
          return item;
        }
      }

      if (config.usdaApiKey) {
        const branded = await usdaSearch(normalized.canonical, 5, 1, ['Branded']).catch(() => [] as FoodItem[]);
        const match = branded.find((f) => f.barcode && normalized.candidates.includes(f.barcode));
        if (match) {
          await cachePut([match]);
          return match;
        }
      }
      return null;
    },

    async details(id: string): Promise<FoodItem | null> {
      const match = FOOD_ID_RE.exec(id);
      if (!match) throw new HttpError(400, 'invalid_food_id', 'That food id is not valid.');
      const [, source, sourceId] = match as unknown as [string, 'usda' | 'off', string];

      if (config.cache) {
        const cached = await config.cache.get([id]).catch(() => [] as FoodItem[]);
        if (cached[0]) return cached[0];
      }

      let item: FoodItem | null = null;
      if (source === 'usda') {
        if (!config.usdaApiKey) throw new HttpError(503, 'usda_unavailable', 'USDA food data is not configured.');
        const json = await getJson(`${usdaBase}/food/${sourceId}`, {
          method: 'GET',
          headers: { 'X-Api-Key': config.usdaApiKey, Accept: 'application/json' },
        });
        item = normalizeUsdaFoodDetail(json);
      } else {
        const json = await getJson(`${offBase}/api/v2/product/${sourceId}?fields=${OFF_FIELDS}`, {
          method: 'GET',
          headers: offHeaders,
        });
        item = normalizeOffProductResponse(json);
      }
      if (item && item.id !== id) item = null;
      if (item) await cachePut([item]);
      return item;
    },
  };
}

export type FoodService = ReturnType<typeof createFoodService>;

/** Adapts rows of the `food_cache` table, validating each stored item and honouring a max age. */
export function parseCachedFoods(rows: readonly unknown[], maxAgeMs: number, now = Date.now()): FoodItem[] {
  const out: FoodItem[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isRecord(row.item) || typeof row.fetched_at !== 'string') continue;
    const fetched = Date.parse(row.fetched_at);
    if (!Number.isFinite(fetched) || now - fetched > maxAgeMs) continue;
    const item = row.item as unknown as FoodItem;
    if (typeof item.id !== 'string' || !FOOD_ID_RE.test(item.id) || !Array.isArray(item.servings)) continue;
    out.push(item);
  }
  return out;
}
