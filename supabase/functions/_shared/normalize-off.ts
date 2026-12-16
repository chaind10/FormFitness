/**
 * Normalises Open Food Facts (OFF) product payloads into FORM's FoodItem model.
 *
 * OFF `<nutrient>_100g` fields are expressed in grams for every mass nutrient (sodium, vitamins
 * and minerals included), energy in kcal/kJ, and alcohol in % vol.
 * Data licence: ODbL (database) / CC BY-SA (images) — attribution is attached to every item.
 */

import {
  ATTRIBUTION,
  baseServing,
  type BaseUnit,
  type FoodItem,
  type NutrientKey,
  roundNutrient,
  sanitizeNutrients,
  type ServingOption,
} from './food-model.ts';
import { normalizeBarcode } from './gtin.ts';
import { parseServingText, servingLabel } from './serving-parse.ts';

const KJ_PER_KCAL = 4.184;
const ETHANOL_DENSITY_G_PER_ML = 0.789;
const ALLOWED_IMAGE_HOSTS = new Set(['images.openfoodfacts.org', 'static.openfoodfacts.org']);

/** OFF nutriment field → FORM nutrient key and multiplier from grams to the FORM unit. */
const OFF_FIELDS: Array<{ field: string; key: NutrientKey; factor: number }> = [
  { field: 'proteins', key: 'protein_g', factor: 1 },
  { field: 'carbohydrates', key: 'carbs_g', factor: 1 },
  { field: 'fat', key: 'fat_g', factor: 1 },
  { field: 'fiber', key: 'fiber_g', factor: 1 },
  { field: 'sugars', key: 'sugars_g', factor: 1 },
  { field: 'added-sugars', key: 'added_sugars_g', factor: 1 },
  { field: 'saturated-fat', key: 'saturated_fat_g', factor: 1 },
  { field: 'trans-fat', key: 'trans_fat_g', factor: 1 },
  { field: 'monounsaturated-fat', key: 'monounsaturated_fat_g', factor: 1 },
  { field: 'polyunsaturated-fat', key: 'polyunsaturated_fat_g', factor: 1 },
  { field: 'cholesterol', key: 'cholesterol_mg', factor: 1000 },
  { field: 'sodium', key: 'sodium_mg', factor: 1000 },
  { field: 'potassium', key: 'potassium_mg', factor: 1000 },
  { field: 'calcium', key: 'calcium_mg', factor: 1000 },
  { field: 'iron', key: 'iron_mg', factor: 1000 },
  { field: 'magnesium', key: 'magnesium_mg', factor: 1000 },
  { field: 'zinc', key: 'zinc_mg', factor: 1000 },
  { field: 'vitamin-a', key: 'vitamin_a_ug', factor: 1_000_000 },
  { field: 'vitamin-c', key: 'vitamin_c_mg', factor: 1000 },
  { field: 'vitamin-d', key: 'vitamin_d_ug', factor: 1_000_000 },
  { field: 'vitamin-b12', key: 'vitamin_b12_ug', factor: 1_000_000 },
  { field: 'caffeine', key: 'caffeine_mg', factor: 1000 },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, max = 300): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Only allows https images from Open Food Facts hosts to reach the client. */
export function safeOffImageUrl(value: unknown): string | undefined {
  const raw = asString(value, 500);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(url.hostname)) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function detectBaseUnit(product: Record<string, unknown>): BaseUnit {
  const unit = asString(product.product_quantity_unit)?.toLowerCase();
  if (unit === 'ml' || unit === 'l' || unit === 'cl') return 'ml';
  const per = asString(product.nutrition_data_per)?.toLowerCase();
  if (per === '100ml') return 'ml';
  const quantity = asString(product.quantity)?.toLowerCase() ?? '';
  return /\d\s*(ml|cl|l|fl\.? ?oz)\b/.test(quantity) ? 'ml' : 'g';
}

export function mapOffNutrients(nutriments: unknown, baseUnit: BaseUnit): Record<string, number> {
  const n = asRecord(nutriments) ?? {};
  const out: Record<string, number> = {};

  const kcal = asNumber(n['energy-kcal_100g']);
  const kj = asNumber(n['energy-kj_100g']) ?? asNumber(n['energy_100g']);
  if (kcal !== undefined) out.energy_kcal = roundNutrient(kcal);
  else if (kj !== undefined) out.energy_kcal = roundNutrient(kj / KJ_PER_KCAL);

  for (const { field, key, factor } of OFF_FIELDS) {
    const value = asNumber(n[`${field}_100g`]);
    if (value !== undefined) out[key] = roundNutrient(value * factor);
  }

  if (out.sodium_mg === undefined) {
    const salt = asNumber(n['salt_100g']);
    if (salt !== undefined) out.sodium_mg = roundNutrient((salt / 2.5) * 1000);
  }

  const alcoholVol = asNumber(n['alcohol_100g']);
  if (alcoholVol !== undefined && baseUnit === 'ml' && alcoholVol <= 100) {
    out.alcohol_g = roundNutrient(alcoholVol * ETHANOL_DENSITY_G_PER_ML);
  }
  return out;
}

/** Normalises an OFF product object (the `product` field of `/api/v2/product/{code}`). */
export function normalizeOffProduct(input: unknown): FoodItem | null {
  const product = asRecord(input);
  if (!product) return null;

  const barcode = normalizeBarcode(asString(product.code, 20) ?? '');
  if (!barcode) return null;

  const name =
    asString(product.product_name, 200) ??
    asString(product.product_name_en, 200) ??
    asString(product.generic_name, 200);
  if (!name) return null;

  const baseUnit = detectBaseUnit(product);
  const nutrientsPer100 = sanitizeNutrients(mapOffNutrients(product.nutriments, baseUnit));

  const servings: ServingOption[] = [baseServing(baseUnit)];
  const servingText = asString(product.serving_size, 80);
  const servingQuantity = asNumber(product.serving_quantity);
  const parsed = parseServingText(servingText);
  const servingAmount =
    servingQuantity !== undefined && servingQuantity > 0 && servingQuantity <= 5000
      ? servingQuantity
      : parsed?.amount;
  if (servingAmount !== undefined && servingAmount > 0) {
    const rounded = Math.round(servingAmount * 10) / 10;
    const label = servingText ? servingLabel(servingText) : `1 serving (${rounded} ${baseUnit})`;
    const hasAmountInLabel = /\d\s*(g|ml)\b/i.test(label);
    servings.push({
      id: 'serving',
      label: hasAmountInLabel ? label : `${label} (${rounded} ${baseUnit})`,
      amount: rounded,
    });
  }

  const packageAmount = asNumber(product.product_quantity);
  if (packageAmount !== undefined && packageAmount > 0 && packageAmount <= 10_000) {
    servings.push({ id: 'package', label: `Whole package (${Math.round(packageAmount)} ${baseUnit})`, amount: packageAmount });
  }

  // cgi/search.pl and /api/v2 return a comma-separated string; search-a-licious returns an array.
  const brands = Array.isArray(product.brands)
    ? product.brands.find((b): b is string => typeof b === 'string' && b.trim().length > 0)?.slice(0, 200)
    : asString(product.brands, 200);
  const item: FoodItem = {
    id: `off:${barcode.canonical}`,
    source: 'off',
    sourceId: barcode.canonical,
    name,
    barcode: barcode.canonical,
    baseUnit,
    nutrientsPer100,
    servings,
    defaultServingId: servings.find((s) => s.id === 'serving')?.id ?? servings[0]!.id,
    attribution: ATTRIBUTION.off,
  };
  const brand = brands?.split(',')[0]?.trim();
  if (brand) item.brand = brand;
  const imageUrl = safeOffImageUrl(product.image_front_small_url ?? product.image_front_url ?? product.image_url);
  if (imageUrl) item.imageUrl = imageUrl;
  const quantity = asString(product.quantity, 60);
  if (quantity) item.description = quantity;
  if (nutrientsPer100.energy_kcal === undefined) item.isIncomplete = true;
  return item;
}

/** Normalises `/api/v2/product/{code}` responses. Returns null when the product is not found. */
export function normalizeOffProductResponse(input: unknown): FoodItem | null {
  const rec = asRecord(input);
  if (!rec) return null;
  const status = asNumber(rec.status);
  if (status !== undefined && status !== 1) return null;
  return normalizeOffProduct(rec.product);
}

/** Normalises search responses from `cgi/search.pl` (`products`) or search-a-licious (`hits`). */
export function normalizeOffSearchResponse(input: unknown): FoodItem[] {
  const rec = asRecord(input);
  if (!rec) return [];
  const list = Array.isArray(rec.products) ? rec.products : Array.isArray(rec.hits) ? rec.hits : [];
  const out: FoodItem[] = [];
  for (const p of list.slice(0, 100)) {
    const item = normalizeOffProduct(p);
    if (item) out.push(item);
  }
  return out;
}
