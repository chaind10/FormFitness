/**
 * Derivations for the Progress tab. Averages only count days that have data, so an unlogged
 * day never drags an average down or reads as "you ate nothing".
 */
import type { Nutrients } from '@shared/food-model.ts';

import type { LinePoint } from '@/components/charts/LineChart';
import { weightTrend, type TrendPoint } from '@/features/progress/logic/progress';
import type { BodyMeasurement } from '@/features/progress/types';
import { addDays, compareDayKeys, diffInDays, formatDayShort, type DayKey } from '@/utils/dates';
import { formatWeight, weightFromKg, type UnitSystem } from '@/utils/units';

export const PROGRESS_RANGES = ['month', 'quarter', 'half', 'year'] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number];

export const RANGE_LABELS: Record<ProgressRange, string> = { month: '1M', quarter: '3M', half: '6M', year: '1Y' };
const RANGE_DAYS: Record<ProgressRange, number> = { month: 30, quarter: 91, half: 182, year: 365 };
const RANGE_WEEKS: Record<ProgressRange, number> = { month: 5, quarter: 13, half: 26, year: 52 };

export function rangeStart(range: ProgressRange, today: DayKey): DayKey {
  return addDays(today, -(RANGE_DAYS[range] - 1));
}

export function rangeWeeks(range: ProgressRange): number {
  return RANGE_WEEKS[range];
}

/** Extra history loaded before a range so the trend line has settled when the chart starts. */
export const TREND_LEAD_IN_DAYS = 30;

export function weightPoints(measurements: readonly BodyMeasurement[], from: DayKey, system: UnitSystem): { points: LinePoint[]; trend: TrendPoint[] } {
  const entries = measurements.filter((m) => m.weightKg !== null).map((m) => ({ dayKey: m.dayKey, weightKg: m.weightKg! }));
  const trend = weightTrend(entries);
  const points = trend
    .filter((p) => compareDayKeys(p.dayKey, from) >= 0)
    .map((p) => ({
      x: diffInDays(from, p.dayKey),
      y: weightFromKg(p.weightKg, system),
      trend: weightFromKg(p.trendKg, system),
      label: formatDayShort(p.dayKey),
    }));
  return { points, trend };
}

/** Neutral wording for the trend's weekly change; small changes read as steady. */
export function describeRate(kgPerWeek: number | null, system: UnitSystem): string | null {
  if (kgPerWeek === null || !Number.isFinite(kgPerWeek)) return null;
  if (Math.abs(kgPerWeek) < 0.05) return 'Steady over the last 3 weeks';
  const amount = formatWeight(Math.abs(kgPerWeek), system, 1);
  return `${kgPerWeek < 0 ? 'Down' : 'Up'} ${amount} a week`;
}

export interface NutritionAverages {
  loggedDays: number;
  avgKcal: number | null;
  avgProteinG: number | null;
  waterDays: number;
  avgWaterMl: number | null;
}

export function nutritionAverages(
  summaries: ReadonlyMap<DayKey, { nutrients: Nutrients; entries: number }>,
  water: ReadonlyMap<DayKey, number>,
): NutritionAverages {
  let loggedDays = 0;
  let kcal = 0;
  let kcalDays = 0;
  let protein = 0;
  let proteinDays = 0;
  for (const s of summaries.values()) {
    if (s.entries <= 0) continue;
    loggedDays += 1;
    if (s.nutrients.energy_kcal !== undefined) {
      kcal += s.nutrients.energy_kcal;
      kcalDays += 1;
    }
    if (s.nutrients.protein_g !== undefined) {
      protein += s.nutrients.protein_g;
      proteinDays += 1;
    }
  }
  let waterTotal = 0;
  let waterDays = 0;
  for (const ml of water.values()) {
    if (ml <= 0) continue;
    waterTotal += ml;
    waterDays += 1;
  }
  return {
    loggedDays,
    avgKcal: kcalDays > 0 ? kcal / kcalDays : null,
    avgProteinG: proteinDays > 0 ? protein / proteinDays : null,
    waterDays,
    avgWaterMl: waterDays > 0 ? waterTotal / waterDays : null,
  };
}
