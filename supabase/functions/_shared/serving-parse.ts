/**
 * Parses free-text serving descriptions from food databases into an amount of grams or
 * millilitres, e.g. "1 cup (240 ml)", "2 tbsp (32 g)", "30g", "1.5 oz".
 */

import type { BaseUnit } from './food-model.ts';

export const GRAMS_PER_OUNCE = 28.349523125;
export const ML_PER_FLUID_OUNCE = 29.5735295625;

export interface ParsedServing {
  amount: number;
  unit: BaseUnit;
}

const UNIT_PATTERNS: Array<{ re: RegExp; unit: BaseUnit; factor: number }> = [
  { re: /^(?:g|gr|grams?|gram)$/i, unit: 'g', factor: 1 },
  { re: /^(?:kg|kilograms?)$/i, unit: 'g', factor: 1000 },
  { re: /^(?:mg|milligrams?)$/i, unit: 'g', factor: 0.001 },
  { re: /^(?:ml|millilit(?:er|re)s?|mls)$/i, unit: 'ml', factor: 1 },
  { re: /^(?:cl|centilit(?:er|re)s?)$/i, unit: 'ml', factor: 10 },
  { re: /^(?:dl|decilit(?:er|re)s?)$/i, unit: 'ml', factor: 100 },
  { re: /^(?:l|lit(?:er|re)s?)$/i, unit: 'ml', factor: 1000 },
  { re: /^(?:fl\.?\s?oz|fluid\s?ounces?)$/i, unit: 'ml', factor: ML_PER_FLUID_OUNCE },
  { re: /^(?:oz|ounces?)$/i, unit: 'g', factor: GRAMS_PER_OUNCE },
  { re: /^(?:lbs?|pounds?)$/i, unit: 'g', factor: 453.59237 },
];

function toNumber(text: string): number | null {
  const normalized = text.replace(',', '.').trim();
  // Simple fractions such as "1/2".
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(normalized);
  if (fraction) {
    const den = Number(fraction[2]);
    return den === 0 ? null : Number(fraction[1]) / den;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Parses a quantity + unit pair such as "240 ml" or "1.5oz". */
export function parseQuantity(text: string): ParsedServing | null {
  const match = /^\s*(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*([a-zA-Z][a-zA-Z.\s]*?)\s*$/.exec(text);
  if (!match) return null;
  const value = toNumber(match[1]!);
  if (value === null || value <= 0) return null;
  const unitText = match[2]!.trim();
  for (const pattern of UNIT_PATTERNS) {
    if (pattern.re.test(unitText)) {
      const amount = value * pattern.factor;
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) return null;
      return { amount: Math.round(amount * 100) / 100, unit: pattern.unit };
    }
  }
  return null;
}

/**
 * Extracts a gram/millilitre amount from a serving description. Prefers a metric value in
 * parentheses ("1 cup (240 ml)") and falls back to the leading quantity ("30 g", "1.5 oz").
 */
export function parseServingText(text: string | null | undefined): ParsedServing | null {
  if (!text || typeof text !== 'string' || text.length > 200) return null;
  const parenthetical = text.match(/\(([^()]*)\)/g) ?? [];
  for (const group of parenthetical) {
    const inner = group.slice(1, -1);
    const parsed = parseQuantity(inner);
    if (parsed) return parsed;
  }
  const withoutParens = text.replace(/\([^()]*\)/g, '').trim();
  return parseQuantity(withoutParens);
}

/** Produces a short human label for a serving, without the redundant metric amount. */
export function servingLabel(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned.length > 60 ? `${cleaned.slice(0, 57)}…` : cleaned;
}
