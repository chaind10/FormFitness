import type { DayKey } from '@/utils/dates';

export interface BodyMeasurement {
  id: string;
  dayKey: DayKey;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const MEASUREMENT_LIMITS = {
  weightKg: { min: 20, max: 400 },
  bodyFatPct: { min: 2, max: 70 },
  waistCm: { min: 30, max: 300 },
  notes: 500,
} as const;
