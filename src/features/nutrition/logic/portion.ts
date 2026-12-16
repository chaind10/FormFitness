/**
 * How much of a food is being logged: a number of servings, or an exact weight or volume. An
 * exact amount becomes its own serving ("150 g") so the diary reads naturally.
 */
import { roundNutrient, type BaseUnit, type ServingOption } from '@shared/food-model.ts';

import { MAX_ENTRY_AMOUNT, validateQuantity } from '@/features/nutrition/logic/nutrients';
import { ML_PER_FL_OZ, type UnitSystem } from '@/utils/units';

export const GRAMS_PER_OZ = 28.349523125;

export type AmountMode = 'servings' | 'weight';

export interface AmountUnit {
  key: 'g' | 'oz' | 'ml' | 'floz';
  label: string;
  /** Base units (g or ml) in one of this unit. */
  toBase: number;
  decimals: number;
}

const UNITS: Record<BaseUnit, AmountUnit[]> = {
  g: [
    { key: 'g', label: 'g', toBase: 1, decimals: 1 },
    { key: 'oz', label: 'oz', toBase: GRAMS_PER_OZ, decimals: 2 },
  ],
  ml: [
    { key: 'ml', label: 'ml', toBase: 1, decimals: 1 },
    { key: 'floz', label: 'fl oz', toBase: ML_PER_FL_OZ, decimals: 2 },
  ],
};

export function amountUnitsFor(baseUnit: BaseUnit): AmountUnit[] {
  return UNITS[baseUnit];
}

export function defaultAmountUnit(baseUnit: BaseUnit, system: UnitSystem): AmountUnit {
  const [metric, imperial] = UNITS[baseUnit];
  return system === 'imperial' ? imperial! : metric!;
}

/** Largest value that can be typed in a unit without going over the per-entry limit. */
export function maxAmountIn(unit: AmountUnit): number {
  return Math.floor((MAX_ENTRY_AMOUNT / unit.toBase) * 10 ** unit.decimals) / 10 ** unit.decimals;
}

function trimNumber(value: number, decimals: number): string {
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor);
}

/** A serving that is exactly the amount typed in. */
export function servingForAmount(value: number, unit: AmountUnit, baseUnit: BaseUnit): ServingOption {
  const amount = roundNutrient(value * unit.toBase);
  const shown = `${trimNumber(value, unit.decimals)} ${unit.label}`;
  return { id: 'amount', label: unit.toBase === 1 ? shown : `${shown} (${Math.round(amount)} ${baseUnit})`, amount };
}

export type PortionResult = { ok: true; serving: ServingOption; quantity: number } | { ok: false; problem: string };

export function portionFromServings(serving: ServingOption | undefined, quantity: number | null): PortionResult {
  if (!serving) return { ok: false, problem: 'Choose a serving size.' };
  if (quantity === null) return { ok: false, problem: 'Enter how many servings.' };
  const problem = validateQuantity(quantity, serving.amount);
  return problem ? { ok: false, problem } : { ok: true, serving, quantity };
}

export function portionFromAmount(value: number | null, unit: AmountUnit, baseUnit: BaseUnit): PortionResult {
  if (value === null) return { ok: false, problem: `Enter an amount in ${unit.label}.` };
  if (!Number.isFinite(value) || value <= 0) return { ok: false, problem: 'Enter an amount greater than zero.' };
  const serving = servingForAmount(value, unit, baseUnit);
  if (serving.amount <= 0) return { ok: false, problem: 'That amount is too small to log.' };
  if (serving.amount > MAX_ENTRY_AMOUNT) return { ok: false, problem: 'That amount is too large for one entry.' };
  return { ok: true, serving, quantity: 1 };
}
