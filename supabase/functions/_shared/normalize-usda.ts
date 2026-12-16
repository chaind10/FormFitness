/**
 * Normalises USDA FoodData Central (FDC) API payloads into FORM's FoodItem model.
 *
 * Every field is treated as untrusted: unexpected shapes are skipped, never thrown on, so one bad
 * record cannot break a whole search page.
 *
 * FDC reference: https://fdc.nal.usda.gov/api-guide (search results and Branded food nutrient
 * values are expressed per 100 g, or per 100 ml for liquids).
 */

import {
  ATTRIBUTION,
  baseServing,
  type BaseUnit,
  type FoodItem,
  type NutrientKey,
  type Nutrients,
  NUTRIENTS,
  roundNutrient,
  sanitizeNutrients,
  type ServingOption,
} from './food-model.ts';
import { normalizeBarcode } from './gtin.ts';
import { parseServingText, servingLabel } from './serving-parse.ts';

/** FDC nutrient ids mapped to FORM nutrient keys, in order of preference. */
const NUTRIENT_ID_MAP: Array<{ ids: number[]; key: NutrientKey }> = [
  { ids: [1008, 2048, 2047], key: 'energy_kcal' },
  { ids: [1003], key: 'protein_g' },
  { ids: [1005, 1050], key: 'carbs_g' },
  { ids: [1004, 1085], key: 'fat_g' },
  { ids: [1079], key: 'fiber_g' },
  { ids: [2000, 1063], key: 'sugars_g' },
  { ids: [1235], key: 'added_sugars_g' },
  { ids: [1258], key: 'saturated_fat_g' },
  { ids: [1257], key: 'trans_fat_g' },
  { ids: [1292], key: 'monounsaturated_fat_g' },
  { ids: [1293], key: 'polyunsaturated_fat_g' },
  { ids: [1253], key: 'cholesterol_mg' },
  { ids: [1093], key: 'sodium_mg' },
  { ids: [1092], key: 'potassium_mg' },
  { ids: [1087], key: 'calcium_mg' },
  { ids: [1089], key: 'iron_mg' },
  { ids: [1090], key: 'magnesium_mg' },
  { ids: [1095], key: 'zinc_mg' },
  { ids: [1106], key: 'vitamin_a_ug' },
  { ids: [1162], key: 'vitamin_c_mg' },
  { ids: [1114], key: 'vitamin_d_ug' },
  { ids: [1178], key: 'vitamin_b12_ug' },
  { ids: [1057], key: 'caffeine_mg' },
  { ids: [1018], key: 'alcohol_g' },
];

const ENERGY_KJ_ID = 1062;
const KJ_PER_KCAL = 4.184;

type RawNutrient = { id: number; unit: string; value: number };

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
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Converts a mass between g, mg and µg. Returns undefined for incompatible units. */
export function convertMass(value: number, from: string, to: 'g' | 'mg' | 'µg'): number | undefined {
  const factors: Record<string, number> = { g: 1, mg: 1e-3, ug: 1e-6, 'µg': 1e-6, mcg: 1e-6 };
  const f = factors[from.toLowerCase()];
  const t = factors[to];
  if (f === undefined || t === undefined) return undefined;
  return (value * f) / t;
}

/** Reads nutrients from either the search shape or the detail shape of FDC payloads. */
function readRawNutrients(list: unknown): RawNutrient[] {
  if (!Array.isArray(list)) return [];
  const out: RawNutrient[] = [];
  for (const item of list.slice(0, 400)) {
    const rec = asRecord(item);
    if (!rec) continue;
    const nested = asRecord(rec.nutrient);
    const id = asNumber(rec.nutrientId) ?? asNumber(nested?.id);
    const unit = asString(rec.unitName) ?? asString(nested?.unitName);
    const value = asNumber(rec.value) ?? asNumber(rec.amount);
    if (id === undefined || unit === undefined || value === undefined) continue;
    out.push({ id, unit: unit.toLowerCase(), value });
  }
  return out;
}

export function mapUsdaNutrients(list: unknown): Nutrients {
  const raw = readRawNutrients(list);
  const byId = new Map<number, RawNutrient>();
  for (const n of raw) {
    // The first occurrence wins; FDC occasionally repeats nutrients with different derivations.
    if (!byId.has(n.id)) byId.set(n.id, n);
  }

  const result: Record<string, number> = {};
  for (const { ids, key } of NUTRIENT_ID_MAP) {
    for (const id of ids) {
      const n = byId.get(id);
      if (!n) continue;
      const def = NUTRIENTS[key];
      let value: number | undefined;
      if (def.unit === 'kcal') {
        if (n.unit === 'kcal') value = n.value;
        else if (n.unit === 'kj') value = n.value / KJ_PER_KCAL;
      } else {
        value = convertMass(n.value, n.unit, def.unit);
      }
      if (value !== undefined) {
        result[key] = roundNutrient(value);
        break;
      }
    }
  }

  if (result.energy_kcal === undefined) {
    const kj = byId.get(ENERGY_KJ_ID);
    if (kj && kj.unit === 'kj') result.energy_kcal = roundNutrient(kj.value / KJ_PER_KCAL);
  }

  return sanitizeNutrients(result);
}

/** Converts ALL-CAPS branded descriptions into readable title case. */
export function tidyFoodName(name: string): string {
  const letters = name.replace(/[^A-Za-z]/g, '');
  const isAllCaps = letters.length > 3 && letters === letters.toUpperCase();
  if (!isAllCaps) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s\-/(&])([a-z])/g, (_m, p: string, c: string) => `${p}${c.toUpperCase()}`);
}

function baseUnitFromServingUnit(unit: string | undefined): BaseUnit {
  if (!unit) return 'g';
  const u = unit.toLowerCase();
  return u === 'ml' || u === 'mlt' || u === 'millilitre' || u === 'milliliter' ? 'ml' : 'g';
}

function uniqueServings(servings: ServingOption[]): ServingOption[] {
  const seen = new Set<string>();
  const out: ServingOption[] = [];
  for (const s of servings) {
    const key = `${s.label.toLowerCase()}|${s.amount}`;
    if (seen.has(key) || !(s.amount > 0) || s.amount > 10_000) continue;
    seen.add(key);
    out.push(s);
  }
  return out.slice(0, 12);
}

/** Normalises one entry of `POST /v1/foods/search` → `foods[]`. */
export function normalizeUsdaSearchFood(input: unknown): FoodItem | null {
  const rec = asRecord(input);
  if (!rec) return null;
  const fdcId = asNumber(rec.fdcId);
  const description = asString(rec.description, 200);
  if (fdcId === undefined || !Number.isInteger(fdcId) || fdcId <= 0 || !description) return null;

  const dataType = asString(rec.dataType) ?? '';
  const servingUnit = asString(rec.servingSizeUnit);
  const baseUnit = baseUnitFromServingUnit(servingUnit);
  const nutrientsPer100 = mapUsdaNutrients(rec.foodNutrients);

  const servings: ServingOption[] = [baseServing(baseUnit)];
  const servingSize = asNumber(rec.servingSize);
  if (servingSize !== undefined && servingSize > 0) {
    const unitText = (servingUnit ?? baseUnit).toLowerCase();
    const parsedAmount = parseServingText(`${servingSize} ${unitText === 'mlt' ? 'ml' : unitText === 'grm' ? 'g' : unitText}`);
    if (parsedAmount) {
      const household = asString(rec.householdServingFullText, 60);
      const amountLabel = `${Math.round(parsedAmount.amount * 10) / 10} ${parsedAmount.unit}`;
      servings.push({
        id: 'serving',
        label: household ? `${servingLabel(household.toLowerCase())} (${amountLabel})` : `1 serving (${amountLabel})`,
        amount: parsedAmount.amount,
      });
    }
  }

  const measures = Array.isArray(rec.foodMeasures) ? rec.foodMeasures : [];
  measures.slice(0, 20).forEach((m, index) => {
    const mr = asRecord(m);
    const grams = asNumber(mr?.gramWeight);
    const text = asString(mr?.disseminationText, 60);
    if (!mr || grams === undefined || grams <= 0 || !text || /quantity not specified/i.test(text)) return;
    servings.push({ id: `measure-${index}`, label: `${servingLabel(text)} (${Math.round(grams)} g)`, amount: grams });
  });

  const brandOwner = asString(rec.brandOwner, 120);
  const brandName = asString(rec.brandName, 120);
  const barcode = asString(rec.gtinUpc, 20);
  const normalizedBarcode = barcode ? normalizeBarcode(barcode) : null;

  const unique = uniqueServings(servings);
  const defaultServing = dataType === 'Branded' && unique.find((s) => s.id === 'serving');

  const item: FoodItem = {
    id: `usda:${fdcId}`,
    source: 'usda',
    sourceId: String(fdcId),
    name: tidyFoodName(description),
    baseUnit,
    nutrientsPer100,
    servings: unique,
    defaultServingId: defaultServing ? defaultServing.id : unique[0]!.id,
    attribution: ATTRIBUTION.usda,
  };
  const brand = brandName ?? brandOwner;
  if (brand) item.brand = tidyFoodName(brand);
  if (normalizedBarcode) item.barcode = normalizedBarcode.canonical;
  if (dataType) item.description = dataType;
  if (nutrientsPer100.energy_kcal === undefined) item.isIncomplete = true;
  return item;
}

/** Normalises the response of `GET /v1/food/{fdcId}` (detail endpoint) including portions. */
export function normalizeUsdaFoodDetail(input: unknown): FoodItem | null {
  const rec = asRecord(input);
  if (!rec) return null;
  const base = normalizeUsdaSearchFood(rec);
  if (!base) return null;

  const portions = Array.isArray(rec.foodPortions) ? rec.foodPortions : [];
  const extra: ServingOption[] = [];
  portions.slice(0, 30).forEach((p, index) => {
    const pr = asRecord(p);
    if (!pr) return;
    const grams = asNumber(pr.gramWeight);
    if (grams === undefined || grams <= 0) return;
    const amount = asNumber(pr.amount) ?? 1;
    const measureUnit = asRecord(pr.measureUnit);
    const unitName = asString(measureUnit?.name, 40);
    const modifier = asString(pr.modifier, 60);
    const description = asString(pr.portionDescription, 60);
    let label = description;
    if (!label || /quantity not specified/i.test(label)) {
      const unit = unitName && unitName !== 'undetermined' ? unitName : modifier;
      if (!unit) return;
      label = `${amount} ${unit}`;
    }
    extra.push({ id: `portion-${index}`, label: `${servingLabel(label)} (${Math.round(grams)} g)`, amount: grams });
  });

  const servings = uniqueServings([...base.servings, ...extra]);
  return { ...base, servings };
}

/** Extracts the list of foods from a search response, dropping malformed rows. */
export function normalizeUsdaSearchResponse(input: unknown): FoodItem[] {
  const rec = asRecord(input);
  const foods = rec && Array.isArray(rec.foods) ? rec.foods : [];
  const out: FoodItem[] = [];
  for (const f of foods.slice(0, 100)) {
    const item = normalizeUsdaSearchFood(f);
    if (item) out.push(item);
  }
  return out;
}
