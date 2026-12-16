/**
 * Pure helpers for the measurement editor: unit-aware bounds, prefilling and turning what the person
 * typed back into a repository input. Values in the form are in the person's display units.
 */
import type { MeasurementInput } from '@/features/progress/schemas';
import { MEASUREMENT_LIMITS as L, type BodyMeasurement } from '@/features/progress/types';
import type { DayKey } from '@/utils/dates';
import { formatLength, formatNumber, formatWeight, lengthFromCm, lengthToCm, lengthUnitLabel, roundTo, weightFromKg, weightToKg, weightUnitLabel, type UnitSystem } from '@/utils/units';

export interface MeasurementFormValues {
  weight: number | null;
  bodyFat: number | null;
  waist: number | null;
  notes: string;
}

export const EMPTY_MEASUREMENT_FORM: MeasurementFormValues = { weight: null, bodyFat: null, waist: null, notes: '' };

export interface FieldBounds {
  min: number;
  max: number;
  decimals: number;
  unit: string;
}

export interface MeasurementBounds {
  weight: FieldBounds;
  bodyFat: FieldBounds;
  waist: FieldBounds;
}

const EPSILON = 1e-9;
/** Rounds up/down at a decimal place, so a converted bound never falls outside the stored range. */
const ceilTo = (value: number, decimals: number) => Math.ceil(value * 10 ** decimals - EPSILON) / 10 ** decimals;
const floorTo = (value: number, decimals: number) => Math.floor(value * 10 ** decimals + EPSILON) / 10 ** decimals;

export function measurementBounds(system: UnitSystem): MeasurementBounds {
  const weightDecimals = system === 'imperial' ? 1 : 2;
  return {
    weight: {
      min: ceilTo(weightFromKg(L.weightKg.min, system), weightDecimals),
      max: floorTo(weightFromKg(L.weightKg.max, system), weightDecimals),
      decimals: weightDecimals,
      unit: weightUnitLabel(system),
    },
    bodyFat: { min: L.bodyFatPct.min, max: L.bodyFatPct.max, decimals: 1, unit: '%' },
    waist: {
      min: ceilTo(lengthFromCm(L.waistCm.min, system), 1),
      max: floorTo(lengthFromCm(L.waistCm.max, system), 1),
      decimals: 1,
      unit: lengthUnitLabel(system),
    },
  };
}

/** Form values for a stored record. With hideWeight the weight is left blank so it is never shown. */
export function formFromMeasurement(m: BodyMeasurement | null, system: UnitSystem, hideWeight: boolean): MeasurementFormValues {
  if (!m) return EMPTY_MEASUREMENT_FORM;
  const b = measurementBounds(system);
  return {
    weight: m.weightKg !== null && !hideWeight ? roundTo(weightFromKg(m.weightKg, system), b.weight.decimals) : null,
    bodyFat: m.bodyFatPct !== null ? roundTo(m.bodyFatPct, b.bodyFat.decimals) : null,
    waist: m.waistCm !== null ? roundTo(lengthFromCm(m.waistCm, system), b.waist.decimals) : null,
    notes: m.notes ?? '',
  };
}

export type MeasurementFormErrors = Partial<Record<'weight' | 'bodyFat' | 'waist' | 'notes' | 'form', string>>;

export type MeasurementFormResult = { ok: true; input: MeasurementInput } | { ok: false; errors: MeasurementFormErrors };

function outOfRange(value: number | null, bounds: FieldBounds): boolean {
  return value !== null && (!Number.isFinite(value) || value < bounds.min || value > bounds.max);
}

function rangeText(bounds: FieldBounds): string {
  const min = formatNumber(bounds.min, bounds.decimals);
  const max = formatNumber(bounds.max, bounds.decimals);
  return bounds.unit === '%' ? `${min}% and ${max}%` : `${min} and ${max} ${bounds.unit}`;
}

/**
 * Validates the form and builds the input that replaces the day's record.
 * A field left exactly as it was prefilled keeps the stored value, so editing notes never nudges a
 * weight through a kg → lb → kg round trip. With hideWeight a blank weight keeps the stored one.
 */
export function measurementFromForm(params: {
  day: DayKey;
  values: MeasurementFormValues;
  initial: MeasurementFormValues;
  base: BodyMeasurement | null;
  system: UnitSystem;
  hideWeight: boolean;
}): MeasurementFormResult {
  const { day, values, initial, base, system, hideWeight } = params;
  const b = measurementBounds(system);
  const errors: MeasurementFormErrors = {};
  if (outOfRange(values.weight, b.weight)) errors.weight = `Enter a weight between ${rangeText(b.weight)}.`;
  if (outOfRange(values.bodyFat, b.bodyFat)) errors.bodyFat = `Body fat must be between ${rangeText(b.bodyFat)}.`;
  if (outOfRange(values.waist, b.waist)) errors.waist = `Enter a waist between ${rangeText(b.waist)}.`;
  const notes = values.notes.trim();
  if (notes.length > L.notes) errors.notes = `Use ${L.notes} characters or fewer.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const keep = <T>(current: number | null, prefilled: number | null, stored: T | null | undefined, convert: (v: number) => number) =>
    current === null ? null : current === prefilled && stored !== null && stored !== undefined ? stored : convert(current);

  let weightKg = keep(values.weight, initial.weight, base?.weightKg, (v) => roundTo(weightToKg(v, system), 3));
  if (weightKg === null && hideWeight) weightKg = base?.weightKg ?? null;
  const bodyFatPct = keep(values.bodyFat, initial.bodyFat, base?.bodyFatPct, (v) => roundTo(v, 1));
  const waistCm = keep(values.waist, initial.waist, base?.waistCm, (v) => roundTo(lengthToCm(v, system), 2));

  if (weightKg === null && bodyFatPct === null && waistCm === null) {
    return { ok: false, errors: { form: 'Enter at least one measurement.' } };
  }
  return { ok: true, input: { dayKey: day, weightKg, bodyFatPct, waistCm, notes: notes || null } };
}

/** Whether anything differs from what the form was opened with. */
export function measurementFormChanged(values: MeasurementFormValues, initial: MeasurementFormValues): boolean {
  return values.weight !== initial.weight || values.bodyFat !== initial.bodyFat || values.waist !== initial.waist || values.notes.trim() !== initial.notes.trim();
}

/** Values for one row, in the person's units, with weight hidden when they asked for that. */
export function measurementSummary(m: BodyMeasurement, system: UnitSystem, hideWeight: boolean): string {
  const parts: string[] = [];
  if (m.weightKg !== null) parts.push(hideWeight ? 'Weight hidden' : formatWeight(m.weightKg, system));
  if (m.bodyFatPct !== null) parts.push(`${formatNumber(m.bodyFatPct, 1)}% body fat`);
  if (m.waistCm !== null) parts.push(`${formatLength(m.waistCm, system)} waist`);
  return parts.join(' · ');
}
