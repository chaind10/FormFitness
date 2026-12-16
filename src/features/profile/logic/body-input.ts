/**
 * Parsing for the body details people type in (date of birth, height, weight), in either unit
 * system. Every function returns a value or a friendly error, never throws.
 */
import { MAX_AGE, MIN_AGE } from '@/features/profile/schemas';
import { MEASUREMENT_LIMITS } from '@/features/progress/types';
import { ageOn, daysInMonth, isValidDayKey, type DayKey } from '@/utils/dates';
import { parseDecimalInput } from '@/utils/numbers';
import { cmToFeetInches, feetInchesToCm, kgToLb, lbToKg, roundTo, type UnitSystem } from '@/utils/units';

export interface Parsed<T> {
  value: T | null;
  error: string | null;
}

const ok = <T,>(value: T): Parsed<T> => ({ value, error: null });
/** Nothing entered: a valid "not provided". */
const NONE: Parsed<never> = { value: null, error: null };
const fail = <T,>(error: string): Parsed<T> => ({ value: null, error });

function intOrNull(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  return Number(t);
}

export interface BirthDateParts {
  day: string;
  month: string;
  year: string;
}

export function birthDateToParts(key: DayKey | null): BirthDateParts {
  if (!key) return { day: '', month: '', year: '' };
  const [y, m, d] = key.split('-');
  return { day: String(Number(d)), month: String(Number(m)), year: y ?? '' };
}

/** All three empty means "not provided". */
export function parseBirthDate(parts: BirthDateParts, today: DayKey): Parsed<DayKey> {
  const filled = [parts.day, parts.month, parts.year].filter((p) => p.trim() !== '').length;
  if (filled === 0) return NONE;
  if (filled < 3) return fail('Enter the day, month and year.');
  const day = intOrNull(parts.day);
  const month = intOrNull(parts.month);
  const year = intOrNull(parts.year);
  if (day === null || month === null || year === null || parts.year.trim().length !== 4) return fail('Enter a valid date, for example 14 3 1994.');
  if (month < 1 || month > 12) return fail('Month must be between 1 and 12.');
  if (year < 1900 || day < 1 || day > daysInMonth(year, month)) return fail('Enter a valid date.');
  const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (!isValidDayKey(key)) return fail('Enter a valid date.');
  if (key > today) return fail("Your date of birth can't be in the future.");
  const age = ageOn(key, today);
  if (age < MIN_AGE) return fail(`FORM is available for people aged ${MIN_AGE} and over.`);
  if (age > MAX_AGE) return fail('Check the year you were born.');
  return ok(key);
}

export interface HeightFields {
  cm: string;
  feet: string;
  inches: string;
}

export const HEIGHT_LIMITS_CM = { min: 100, max: 250 } as const;

export function heightToFields(cm: number | null): HeightFields {
  if (cm === null) return { cm: '', feet: '', inches: '' };
  const { feet, inches } = cmToFeetInches(cm);
  return { cm: String(roundTo(cm, 0)), feet: String(feet), inches: String(inches) };
}

export function parseHeight(fields: HeightFields, system: UnitSystem): Parsed<number> {
  let cm: number | null;
  if (system === 'metric') {
    if (fields.cm.trim() === '') return NONE;
    cm = parseDecimalInput(fields.cm);
    if (cm === null) return fail('Enter your height in centimetres.');
  } else {
    if (fields.feet.trim() === '' && fields.inches.trim() === '') return NONE;
    const feet = parseDecimalInput(fields.feet || '0');
    const inches = parseDecimalInput(fields.inches || '0');
    if (feet === null || inches === null || feet < 0 || inches < 0 || inches >= 12 || !Number.isInteger(feet)) {
      return fail('Enter feet and inches, for example 5 ft 9 in.');
    }
    cm = feetInchesToCm(feet, inches);
  }
  if (cm < HEIGHT_LIMITS_CM.min || cm > HEIGHT_LIMITS_CM.max) {
    return fail(system === 'metric' ? 'Height must be between 100 and 250 cm.' : 'Height must be between 3 ft 4 in and 8 ft 2 in.');
  }
  return ok(roundTo(cm, 1));
}

export function weightToField(kg: number | null, system: UnitSystem): string {
  if (kg === null) return '';
  return String(roundTo(system === 'imperial' ? kgToLb(kg) : kg, 1));
}

export function parseWeight(text: string, system: UnitSystem): Parsed<number> {
  if (text.trim() === '') return NONE;
  const value = parseDecimalInput(text);
  if (value === null || value <= 0) return fail('Enter your weight as a number.');
  const kg = system === 'imperial' ? lbToKg(value) : value;
  const { min, max } = MEASUREMENT_LIMITS.weightKg;
  if (kg < min || kg > max) {
    return fail(system === 'imperial' ? `Weight must be between ${Math.round(kgToLb(min))} and ${Math.round(kgToLb(max))} lb.` : `Weight must be between ${min} and ${max} kg.`);
  }
  return ok(roundTo(kg, 2));
}
