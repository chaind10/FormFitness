/**
 * Calendar-day utilities.
 *
 * Diary entries, water logs and planned workouts belong to a *local calendar day*, represented as
 * a `DayKey` string ("YYYY-MM-DD"). Day arithmetic is done on calendar components, never by adding
 * multiples of 24 hours, so daylight-saving transitions cannot shift a day.
 */

export type DayKey = string & { readonly __brand: 'DayKey' };
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string') return false;
  const m = DAY_KEY_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function assertDayKey(value: string): DayKey {
  if (!isValidDayKey(value)) throw new RangeError(`Invalid day key: ${value}`);
  return value;
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** The local calendar day of `date`. */
export function toDayKey(date: Date = new Date()): DayKey {
  if (Number.isNaN(date.getTime())) throw new RangeError('Invalid date');
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` as DayKey;
}

function parts(key: DayKey): [number, number, number] {
  const m = DAY_KEY_RE.exec(key);
  if (!m) throw new RangeError(`Invalid day key: ${key}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Local midnight at the start of the day. */
export function dayKeyToDate(key: DayKey): Date {
  const [y, m, d] = parts(key);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function addDays(key: DayKey, amount: number): DayKey {
  if (!Number.isInteger(amount)) throw new RangeError('amount must be an integer');
  const [y, m, d] = parts(key);
  // UTC arithmetic on calendar components is immune to DST.
  const date = new Date(Date.UTC(y, m - 1, d + amount));
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` as DayKey;
}

/** Whole calendar days from `from` to `to` (positive when `to` is later). */
export function diffInDays(from: DayKey, to: DayKey): number {
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function weekdayOf(key: DayKey): Weekday {
  const [y, m, d] = parts(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday;
}

export function startOfWeek(key: DayKey, weekStartsOn: Weekday = 1): DayKey {
  const offset = (weekdayOf(key) - weekStartsOn + 7) % 7;
  return addDays(key, -offset);
}

export function weekDays(key: DayKey, weekStartsOn: Weekday = 1): DayKey[] {
  const start = startOfWeek(key, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Inclusive range of day keys. Returns [] when `to` is before `from`. Capped at 3660 days. */
export function dayRange(from: DayKey, to: DayKey): DayKey[] {
  const count = diffInDays(from, to);
  if (count < 0) return [];
  if (count > 3660) throw new RangeError('Day range too large');
  return Array.from({ length: count + 1 }, (_, i) => addDays(from, i));
}

export function compareDayKeys(a: DayKey, b: DayKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Exact age in completed years. Someone born on 29 Feb has a birthday on 28 Feb in common years. */
export function ageOn(dateOfBirth: DayKey, on: DayKey): number {
  const [by, bm, bd] = parts(dateOfBirth);
  const [y, m, d] = parts(on);
  let age = y - by;
  const birthdayDay = Math.min(bd, daysInMonth(y, bm));
  if (m < bm || (m === bm && d < birthdayDay)) age -= 1;
  return age;
}

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

export function dayPartForHour(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function greetingFor(date: Date, firstName?: string | null): string {
  const part = dayPartForHour(date.getHours());
  const base =
    part === 'morning'
      ? 'Good morning'
      : part === 'afternoon'
        ? 'Good afternoon'
        : part === 'evening'
          ? 'Good evening'
          : 'Hello';
  const name = firstName?.trim();
  return name ? `${base}, ${name}.` : `${base}.`;
}

export function formatDayLong(key: DayKey, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(
    dayKeyToDate(key),
  );
}

/** "Wednesday, Dec 16". */
export function formatDayMedium(key: DayKey, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'short', day: 'numeric' }).format(dayKeyToDate(key));
}

export function formatDayShort(key: DayKey, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(dayKeyToDate(key));
}

/** History label: "Mon, Dec 14" within the current year, "Dec 14, 2025" for other years. */
export function formatDayInHistory(key: DayKey, today: DayKey, locale?: string): string {
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  const options: Intl.DateTimeFormatOptions = sameYear
    ? { weekday: 'short', month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' };
  return new Intl.DateTimeFormat(locale, options).format(dayKeyToDate(key));
}

/** For use inside a sentence: "today", "yesterday", "tomorrow", or the date itself. */
export function relativeDayPhrase(key: DayKey, today: DayKey, locale?: string): string {
  const label = relativeDayLabel(key, today, locale);
  return Math.abs(diffInDays(today, key)) <= 1 ? label.toLowerCase() : label;
}

export function weekdayInitial(weekday: Weekday, locale?: string): string {
  // 2023-01-01 was a Sunday.
  const date = new Date(2023, 0, 1 + weekday);
  return new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(date);
}

export function weekdayShort(weekday: Weekday, locale?: string): string {
  const date = new Date(2023, 0, 1 + weekday);
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
}

/** Full weekday name, e.g. "Sunday" (2023-01-01 was a Sunday). */
export function weekdayLong(weekday: Weekday, locale?: string): string {
  const date = new Date(2023, 0, 1 + weekday);
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
}

/** "Today", "Yesterday", "Tomorrow" or a short date. */
export function relativeDayLabel(key: DayKey, today: DayKey, locale?: string): string {
  const diff = diffInDays(today, key);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(
    dayKeyToDate(key),
  );
}
