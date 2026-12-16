/**
 * Characters that are invisible or change how the text around them is shown: control characters,
 * zero-width marks, bidirectional overrides and isolates, line and paragraph separators and the
 * byte-order mark. They have no place in a name and can disguise text, so names reject them and
 * text from outside sources has them removed. The database applies the same rule to names.
 */
export const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]/;
const UNSAFE_TEXT_ALL = new RegExp(UNSAFE_TEXT_RE.source, 'g');

export function hasUnsafeText(value: string): boolean {
  return UNSAFE_TEXT_RE.test(value);
}

/** Removes unsafe characters, then trims. */
export function stripUnsafeText(value: string): string {
  return value.replace(UNSAFE_TEXT_ALL, '').trim();
}
