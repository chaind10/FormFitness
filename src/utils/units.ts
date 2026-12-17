/**
 * Unit conversion and formatting.
 *
 * Canonical storage units: kilograms, centimetres, millilitres, metres and seconds. Conversion to
 * imperial happens only at the presentation boundary, so stored data never accumulates rounding
 * errors from repeated conversions.
 */

export type UnitSystem = 'metric' | 'imperial';

export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;
export const ML_PER_FL_OZ = 29.5735295625;
export const METERS_PER_MILE = 1609.344;
export const METERS_PER_FOOT = 0.3048;

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number`);
}

/**
 * Rounds half away from zero at `decimals` places. Uses decimal exponent shifting so values such
 * as 1.005 round as written (1.01) rather than as their binary approximation (1.00).
 */
export function roundTo(value: number, decimals = 0): number {
  assertFinite(value, 'value');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 12) {
    throw new RangeError('decimals must be an integer between 0 and 12');
  }
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const text = String(abs);
  let result: number;
  if (text.includes('e')) {
    const factor = 10 ** decimals;
    result = Math.round(abs * factor) / factor;
  } else {
    result = Number(`${Math.round(Number(`${text}e${decimals}`))}e-${decimals}`);
  }
  const signed = sign * result;
  return signed === 0 ? 0 : signed; // normalise -0
}

/** Rounds to the nearest multiple of `step` (e.g. 2.5 kg plates). */
export function roundToStep(value: number, step: number): number {
  assertFinite(value, 'value');
  if (!(step > 0)) throw new RangeError('step must be positive');
  return roundTo(Math.round(value / step) * step, 6);
}

export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToKg = (lb: number): number => lb * KG_PER_LB;
export const mlToFlOz = (ml: number): number => ml / ML_PER_FL_OZ;
export const flOzToMl = (oz: number): number => oz * ML_PER_FL_OZ;
export const metersToMiles = (m: number): number => m / METERS_PER_MILE;
export const milesToMeters = (mi: number): number => mi * METERS_PER_MILE;

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  assertFinite(cm, 'cm');
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

export function feetInchesToCm(feet: number, inches: number): number {
  assertFinite(feet, 'feet');
  assertFinite(inches, 'inches');
  return (feet * 12 + inches) * CM_PER_INCH;
}

/** Converts a user-entered weight in the display unit to kilograms. */
export function weightToKg(value: number, system: UnitSystem): number {
  return system === 'imperial' ? lbToKg(value) : value;
}

/** Converts kilograms to the display unit (not rounded). */
export function weightFromKg(kg: number, system: UnitSystem): number {
  return system === 'imperial' ? kgToLb(kg) : kg;
}

export function weightUnitLabel(system: UnitSystem): 'kg' | 'lb' {
  return system === 'imperial' ? 'lb' : 'kg';
}

/** Default loading increment for progression suggestions. */
export function weightIncrementKg(system: UnitSystem): number {
  return system === 'imperial' ? lbToKg(5) : 2.5;
}

const groupFormatterCache = new Map<string, Intl.NumberFormat>();
function numberFormatter(decimals: number, locale?: string): Intl.NumberFormat {
  const key = `${locale ?? 'default'}|${decimals}`;
  let f = groupFormatterCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
    groupFormatterCache.set(key, f);
  }
  return f;
}

/** Formats a number with grouping separators, e.g. 1840 → "1,840". */
export function formatNumber(value: number, decimals = 0, locale?: string): string {
  if (!Number.isFinite(value)) return '—';
  return numberFormatter(decimals, locale).format(roundTo(value, decimals));
}

const fixedFormatterCache = new Map<string, Intl.NumberFormat>();
/** Like formatNumber, but always shows the decimals: 76 → "76.0". For headline values that change by tenths. */
export function formatFixed(value: number, decimals = 1, locale?: string): string {
  if (!Number.isFinite(value)) return '—';
  const digits = Math.min(Math.max(Math.floor(decimals), 0), 6);
  const key = `${locale ?? 'default'}|${digits}`;
  let f = fixedFormatterCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    fixedFormatterCache.set(key, f);
  }
  return f.format(roundTo(value, digits));
}

export function formatWeight(kg: number | null | undefined, system: UnitSystem, decimals = 1): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  return `${formatNumber(weightFromKg(kg, system), decimals)} ${weightUnitLabel(system)}`;
}

/** Body lengths (waist and similar): centimetres, or inches in imperial. */
export function lengthFromCm(cm: number, system: UnitSystem): number {
  return system === 'imperial' ? cm / CM_PER_INCH : cm;
}

export function lengthToCm(value: number, system: UnitSystem): number {
  return system === 'imperial' ? value * CM_PER_INCH : value;
}

export function lengthUnitLabel(system: UnitSystem): 'cm' | 'in' {
  return system === 'imperial' ? 'in' : 'cm';
}

export function formatLength(cm: number | null | undefined, system: UnitSystem, decimals = 1): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm)) return '—';
  return `${formatNumber(lengthFromCm(cm, system), decimals)} ${lengthUnitLabel(system)}`;
}

export function formatHeight(cm: number | null | undefined, system: UnitSystem): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm)) return '—';
  if (system === 'imperial') {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}′ ${inches}″`;
  }
  return `${formatNumber(cm, 0)} cm`;
}

export function formatVolume(ml: number | null | undefined, system: UnitSystem): string {
  if (ml === null || ml === undefined || !Number.isFinite(ml)) return '—';
  if (system === 'imperial') return `${formatNumber(mlToFlOz(ml), 0)} fl oz`;
  if (Math.abs(ml) >= 1000) return `${formatNumber(ml / 1000, 2)} L`;
  return `${formatNumber(ml, 0)} ml`;
}

export function formatDistance(meters: number | null | undefined, system: UnitSystem): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return '—';
  if (system === 'imperial') return `${formatNumber(metersToMiles(meters), 2)} mi`;
  if (meters < 1000) return `${formatNumber(meters, 0)} m`;
  return `${formatNumber(meters / 1000, 2)} km`;
}

/** Formats seconds as mm:ss, or h:mm:ss from an hour. Negative input is clamped to zero. */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) return '—';
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
  return `${String(minutes).padStart(2, '0')}:${ss}`;
}

/** Human duration such as "1 h 5 min" or "45 min". */
export function formatDurationWords(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0 min';
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Pace for distance activities. Returns null when distance or duration is missing or zero, so
 * the UI never shows a fabricated value.
 */
export function formatPace(
  durationSeconds: number | null | undefined,
  meters: number | null | undefined,
  system: UnitSystem,
): string | null {
  if (!durationSeconds || !meters || durationSeconds <= 0 || meters <= 0) return null;
  const unitMeters = system === 'imperial' ? METERS_PER_MILE : 1000;
  const secondsPerUnit = durationSeconds / (meters / unitMeters);
  if (!Number.isFinite(secondsPerUnit) || secondsPerUnit > 24 * 3600) return null;
  return `${formatDuration(secondsPerUnit)} /${system === 'imperial' ? 'mi' : 'km'}`;
}

export function formatSpeed(
  durationSeconds: number | null | undefined,
  meters: number | null | undefined,
  system: UnitSystem,
): string | null {
  if (!durationSeconds || !meters || durationSeconds <= 0 || meters <= 0) return null;
  const hours = durationSeconds / 3600;
  const value = system === 'imperial' ? metersToMiles(meters) / hours : meters / 1000 / hours;
  return `${formatNumber(value, 1)} ${system === 'imperial' ? 'mph' : 'km/h'}`;
}
