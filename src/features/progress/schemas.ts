import { z } from 'zod';

import { MEASUREMENT_LIMITS as L } from '@/features/progress/types';
import { isValidDayKey } from '@/utils/dates';

const range = (min: number, max: number, message: string) => z.number().min(min, message).max(max, message).nullable();

export const MeasurementInputSchema = z
  .object({
    dayKey: z.string().refine(isValidDayKey, 'Invalid date.'),
    weightKg: range(L.weightKg.min, L.weightKg.max, 'Weight must be between 20 and 400 kg.'),
    bodyFatPct: range(L.bodyFatPct.min, L.bodyFatPct.max, 'Body fat must be between 2% and 70%.'),
    waistCm: range(L.waistCm.min, L.waistCm.max, 'Waist must be between 30 and 300 cm.'),
    notes: z.string().trim().max(L.notes, 'Use 500 characters or fewer.').nullable(),
  })
  .refine((m) => m.weightKg !== null || m.bodyFatPct !== null || m.waistCm !== null, 'Enter at least one measurement.');

export type MeasurementInput = z.input<typeof MeasurementInputSchema>;
