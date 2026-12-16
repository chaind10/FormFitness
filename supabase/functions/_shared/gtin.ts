/**
 * Barcode (GTIN) validation and normalisation.
 *
 * Supports GTIN-8 (EAN-8), GTIN-12 (UPC-A), GTIN-13 (EAN-13), GTIN-14 and UPC-E (8-digit
 * compressed UPC-A). All functions are pure and dependency-free.
 */

const DIGITS_ONLY = /^\d+$/;

/** Computes the GS1 check digit for the given digits (without the check digit). */
export function gs1CheckDigit(body: string): number {
  if (!DIGITS_ONLY.test(body)) throw new Error('Barcode body must contain digits only');
  let sum = 0;
  // Weights alternate 3,1,3,1... starting from the rightmost digit of the body.
  for (let i = 0; i < body.length; i += 1) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidCheckDigit(code: string): boolean {
  if (!DIGITS_ONLY.test(code) || code.length < 2) return false;
  const body = code.slice(0, -1);
  const check = code.charCodeAt(code.length - 1) - 48;
  return gs1CheckDigit(body) === check;
}

/** Expands an 8-digit UPC-E code to its 12-digit UPC-A equivalent, or null if not UPC-E. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const ns = code[0]!;
  const d = code.slice(1, 7);
  const check = code[7]!;
  const last = Number(d[5]);
  let body: string;
  if (last <= 2) {
    body = `${ns}${d[0]}${d[1]}${d[5]}0000${d[2]}${d[3]}${d[4]}`;
  } else if (last === 3) {
    body = `${ns}${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`;
  } else if (last === 4) {
    body = `${ns}${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`;
  } else {
    body = `${ns}${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${d[5]}`;
  }
  const upcA = `${body}${check}`;
  return hasValidCheckDigit(upcA) ? upcA : null;
}

export interface NormalizedBarcode {
  /** Canonical form used as the cache key (GTIN-13 where possible). */
  canonical: string;
  /** All equivalent representations worth querying, canonical first. */
  candidates: string[];
}

/**
 * Validates and normalises a scanned or typed barcode. Returns null for anything that is not a
 * valid GTIN, so untrusted input never reaches upstream APIs unchecked.
 */
export function normalizeBarcode(raw: string): NormalizedBarcode | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/[\s-]/g, '');
  if (!DIGITS_ONLY.test(code) || code.length > 14) return null;

  const candidates = new Set<string>();

  if (code.length === 8) {
    const upcA = expandUpcE(code);
    if (upcA) {
      candidates.add(`0${upcA}`);
      candidates.add(upcA);
    }
    if (hasValidCheckDigit(code)) candidates.add(code); // EAN-8
  } else if (code.length === 12) {
    if (hasValidCheckDigit(code)) {
      candidates.add(`0${code}`);
      candidates.add(code);
    }
  } else if (code.length === 13) {
    if (hasValidCheckDigit(code)) {
      candidates.add(code);
      if (code.startsWith('0')) candidates.add(code.slice(1));
    }
  } else if (code.length === 14) {
    if (hasValidCheckDigit(code)) {
      candidates.add(code);
      if (code.startsWith('0')) candidates.add(code.slice(1));
    }
  }

  const list = [...candidates];
  if (list.length === 0) return null;
  return { canonical: list[0]!, candidates: list };
}
