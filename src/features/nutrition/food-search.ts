/**
 * Food lookup: bundled reference foods (offline), plus USDA FoodData Central and Open Food Facts
 * through the `foods` Edge Function, which holds the provider keys. Responses are re-validated
 * here so a faulty or compromised response can never put malformed data into the diary.
 */
import { isFoodItemLike, sanitizeNutrients, type FoodItem, type ServingOption } from '@shared/food-model.ts';
import { normalizeBarcode } from '@shared/gtin.ts';
import { safeOffImageUrl } from '@shared/normalize-off.ts';

import { normalizeSearchText } from '@/features/exercises/logic/library';
import { REFERENCE_FOODS } from '@/features/nutrition/catalog/reference-foods';
import { getSupabase } from '@/services/supabase/client';
import { stripUnsafeText } from '@/utils/text';

export type RemoteStatus = 'ok' | 'offline' | 'unavailable' | 'not_found' | 'rate_limited' | 'local';

const MAX_TEXT = 200;
const ID_RE = /^(usda|off|custom|recipe|bundled):[A-Za-z0-9._-]{1,64}$/;

function cleanText(value: unknown, max = MAX_TEXT): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = stripUnsafeText(value);
  return cleaned ? cleaned.slice(0, max) : undefined;
}

/** Returns a safe copy of a food from the network, or null when it is unusable. */
export function sanitizeFoodItem(value: unknown): FoodItem | null {
  if (!isFoodItemLike(value)) return null;
  if (!ID_RE.test(value.id)) return null;
  const name = cleanText(value.name);
  if (!name) return null;
  const servings: ServingOption[] = [];
  for (const s of value.servings.slice(0, 20)) {
    if (typeof s !== 'object' || s === null) continue;
    const { id, label, amount } = s as Partial<ServingOption>;
    const cleanLabel = cleanText(label, 80);
    if (typeof id !== 'string' || id.length > 40 || !cleanLabel || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 10_000) {
      continue;
    }
    servings.push({ id, label: cleanLabel, amount });
  }
  if (servings.length === 0) servings.push({ id: `100${value.baseUnit}`, label: `100 ${value.baseUnit}`, amount: 100 });
  const defaultServingId = servings.some((s) => s.id === value.defaultServingId) ? value.defaultServingId : servings[0]!.id;
  const item: FoodItem = {
    id: value.id,
    source: value.source,
    sourceId: cleanText(value.sourceId, 64) ?? value.id,
    name,
    baseUnit: value.baseUnit,
    nutrientsPer100: sanitizeNutrients(value.nutrientsPer100 as Record<string, unknown>),
    servings,
    defaultServingId,
  };
  const brand = cleanText(value.brand, 120);
  if (brand) item.brand = brand;
  const barcode = cleanText(value.barcode, 32);
  if (barcode) item.barcode = barcode;
  const attribution = cleanText(value.attribution, 200);
  if (attribution) item.attribution = attribution;
  // Only images from the hosts the server allows, so a bad response can't make the app load
  // (and reveal the person's IP address to) an arbitrary site.
  const imageUrl = safeOffImageUrl(value.imageUrl);
  if (imageUrl) item.imageUrl = imageUrl;
  if (value.isIncomplete === true || item.nutrientsPer100.energy_kcal === undefined) item.isIncomplete = true;
  return item;
}

/** Offline search over bundled foods: every word of the query must appear in the name. */
export function searchReferenceFoods(query: string, limit = 20): FoodItem[] {
  const words = query.slice(0, 80).split(/\s+/).map(normalizeSearchText).filter(Boolean);
  if (words.length === 0) return [];
  return REFERENCE_FOODS.map((food) => ({ food, name: normalizeSearchText(food.name) }))
    .filter(({ name }) => words.every((w) => name.includes(w)))
    .sort((a, b) => Number(b.name.startsWith(words[0]!)) - Number(a.name.startsWith(words[0]!)) || a.name.length - b.name.length)
    .slice(0, limit)
    .map(({ food }) => food);
}

export function referenceFood(id: string): FoodItem | null {
  return REFERENCE_FOODS.find((f) => f.id === id) ?? null;
}

async function invokeFoods(body: Record<string, unknown>): Promise<{ data: unknown; status: RemoteStatus }> {
  const sb = getSupabase();
  if (!sb) return { data: null, status: 'local' };
  let result: Awaited<ReturnType<typeof sb.functions.invoke>>;
  try {
    result = await sb.functions.invoke('foods', { body });
  } catch {
    return { data: null, status: 'unavailable' };
  }
  const { data, error } = result;
  if (!error) return { data, status: 'ok' };
  const name = (error as { name?: string }).name;
  if (name === 'FunctionsFetchError') return { data: null, status: 'offline' };
  const response = (error as { context?: unknown }).context;
  if (response instanceof Response) {
    if (response.status === 404) return { data: null, status: 'not_found' };
    if (response.status === 429) return { data: null, status: 'rate_limited' };
  }
  return { data: null, status: 'unavailable' };
}

export async function searchRemoteFoods(query: string, page = 1): Promise<{ items: FoodItem[]; status: RemoteStatus }> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { items: [], status: 'ok' };
  const { data, status } = await invokeFoods({ action: 'search', query: trimmed.slice(0, 80), page });
  if (status !== 'ok') return { items: [], status };
  const raw = (data as { items?: unknown })?.items;
  const items = Array.isArray(raw) ? raw.slice(0, 60).map(sanitizeFoodItem).filter((f): f is FoodItem => f !== null) : [];
  return { items, status };
}

export async function lookupBarcode(raw: string): Promise<{ item: FoodItem | null; status: RemoteStatus }> {
  const normalized = normalizeBarcode(raw);
  if (!normalized) return { item: null, status: 'not_found' };
  const { data, status } = await invokeFoods({ action: 'barcode', barcode: raw.trim().slice(0, 32) });
  if (status !== 'ok') return { item: null, status };
  return { item: sanitizeFoodItem((data as { item?: unknown })?.item), status };
}

export async function foodDetails(id: string): Promise<{ item: FoodItem | null; status: RemoteStatus }> {
  if (!/^(usda|off):\d{1,14}$/.test(id)) return { item: null, status: 'not_found' };
  const { data, status } = await invokeFoods({ action: 'details', id });
  if (status !== 'ok') return { item: null, status };
  return { item: sanitizeFoodItem((data as { item?: unknown })?.item), status };
}
