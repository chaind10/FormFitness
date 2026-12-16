import type { Nutrients } from '@shared/food-model.ts';

import {
  EMPTY_MEASUREMENT_FORM,
  formFromMeasurement,
  measurementBounds,
  measurementFormChanged,
  measurementFromForm,
  measurementSummary,
  type MeasurementFormValues,
} from '@/features/progress/logic/measurement-form';
import { describeRate, nutritionAverages, rangeStart, rangeWeeks, weightPoints, PROGRESS_RANGES } from '@/features/progress/logic/overview';
import { MeasurementInputSchema } from '@/features/progress/schemas';
import { MEASUREMENT_LIMITS, type BodyMeasurement } from '@/features/progress/types';
import { assertDayKey, type DayKey } from '@/utils/dates';
import { lengthToCm, weightToKg, type UnitSystem } from '@/utils/units';

const DAY = assertDayKey('2026-12-16');
const record = (m: Partial<BodyMeasurement> = {}): BodyMeasurement => ({
  id: 'm1',
  dayKey: DAY,
  weightKg: 80,
  bodyFatPct: 18.4,
  waistCm: 84.5,
  notes: 'Morning',
  createdAt: '2026-12-16T07:00:00.000Z',
  updatedAt: '2026-12-16T07:00:00.000Z',
  ...m,
});

const submit = (
  values: Partial<MeasurementFormValues>,
  opts: { initial?: MeasurementFormValues; base?: BodyMeasurement | null; system?: UnitSystem; hideWeight?: boolean } = {},
) =>
  measurementFromForm({
    day: DAY,
    values: { ...EMPTY_MEASUREMENT_FORM, ...values },
    initial: opts.initial ?? EMPTY_MEASUREMENT_FORM,
    base: opts.base ?? null,
    system: opts.system ?? 'metric',
    hideWeight: opts.hideWeight ?? false,
  });

describe('measurementBounds', () => {
  it.each(['metric', 'imperial'] as const)('keeps %s bounds inside the stored limits after conversion', (system) => {
    const b = measurementBounds(system);
    expect(weightToKg(b.weight.min, system)).toBeGreaterThanOrEqual(MEASUREMENT_LIMITS.weightKg.min);
    expect(weightToKg(b.weight.max, system)).toBeLessThanOrEqual(MEASUREMENT_LIMITS.weightKg.max);
    expect(lengthToCm(b.waist.min, system)).toBeGreaterThanOrEqual(MEASUREMENT_LIMITS.waistCm.min);
    expect(lengthToCm(b.waist.max, system)).toBeLessThanOrEqual(MEASUREMENT_LIMITS.waistCm.max);
  });

  it('uses the person’s units', () => {
    expect(measurementBounds('metric')).toMatchObject({ weight: { min: 20, max: 400, unit: 'kg', decimals: 2 }, waist: { min: 30, max: 300, unit: 'cm' } });
    expect(measurementBounds('imperial')).toMatchObject({ weight: { min: 44.1, max: 881.8, unit: 'lb', decimals: 1 }, waist: { min: 11.9, max: 118.1, unit: 'in' } });
  });

  it('accepts every value at the imperial edges once converted', () => {
    const b = measurementBounds('imperial');
    for (const weight of [b.weight.min, b.weight.max]) {
      for (const waist of [b.waist.min, b.waist.max]) {
        const result = submit({ weight, waist }, { system: 'imperial' });
        expect(result.ok).toBe(true);
        if (result.ok) expect(MeasurementInputSchema.safeParse(result.input).success).toBe(true);
      }
    }
  });
});

describe('formFromMeasurement', () => {
  it('starts empty without a record', () => {
    expect(formFromMeasurement(null, 'metric', false)).toEqual(EMPTY_MEASUREMENT_FORM);
  });

  it('prefills in the person’s units', () => {
    expect(formFromMeasurement(record(), 'metric', false)).toEqual({ weight: 80, bodyFat: 18.4, waist: 84.5, notes: 'Morning' });
    expect(formFromMeasurement(record(), 'imperial', false)).toEqual({ weight: 176.4, bodyFat: 18.4, waist: 33.3, notes: 'Morning' });
  });

  it('never prefills a hidden weight', () => {
    expect(formFromMeasurement(record(), 'metric', true).weight).toBeNull();
  });

  it('keeps missing values blank', () => {
    expect(formFromMeasurement(record({ weightKg: null, bodyFatPct: null, waistCm: null, notes: null }), 'metric', false)).toEqual(EMPTY_MEASUREMENT_FORM);
  });
});

describe('measurementFromForm', () => {
  it('converts imperial input to stored units', () => {
    const result = submit({ weight: 176.5, waist: 33 }, { system: 'imperial' });
    expect(result).toEqual({ ok: true, input: { dayKey: DAY, weightKg: 80.059, bodyFatPct: null, waistCm: 83.82, notes: null } });
  });

  it('keeps stored values for untouched fields, so there is no unit round-trip drift', () => {
    const base = record({ weightKg: 80.123, waistCm: 84.567 });
    const initial = formFromMeasurement(base, 'imperial', false);
    const result = submit({ ...initial, notes: 'Evening' }, { initial, base, system: 'imperial' });
    expect(result.ok && result.input).toMatchObject({ weightKg: 80.123, waistCm: 84.567, bodyFatPct: 18.4, notes: 'Evening' });
  });

  it('removes a field the person cleared', () => {
    const base = record();
    const initial = formFromMeasurement(base, 'metric', false);
    const result = submit({ ...initial, waist: null }, { initial, base });
    expect(result.ok && result.input.waistCm).toBeNull();
  });

  it('keeps a hidden weight when the field is left blank, and replaces it when one is typed', () => {
    const base = record();
    const initial = formFromMeasurement(base, 'metric', true);
    const kept = submit({ ...initial, notes: '' }, { initial, base, hideWeight: true });
    expect(kept.ok && kept.input.weightKg).toBe(80);
    const typed = submit({ ...initial, weight: 79.5 }, { initial, base, hideWeight: true });
    expect(typed.ok && typed.input.weightKg).toBe(79.5);
  });

  it('asks for at least one measurement', () => {
    expect(submit({})).toEqual({ ok: false, errors: { form: 'Enter at least one measurement.' } });
    expect(submit({ notes: 'Only a note' })).toMatchObject({ ok: false });
  });

  it('accepts the exact limits and rejects anything past them, with unit-aware messages', () => {
    expect(submit({ weight: 20, bodyFat: 2, waist: 30 }).ok).toBe(true);
    expect(submit({ weight: 400, bodyFat: 70, waist: 300 }).ok).toBe(true);
    const low = submit({ weight: 19.99, bodyFat: 1.9, waist: 29.9 });
    expect(low).toEqual({
      ok: false,
      errors: {
        weight: 'Enter a weight between 20 and 400 kg.',
        bodyFat: 'Body fat must be between 2% and 70%.',
        waist: 'Enter a waist between 30 and 300 cm.',
      },
    });
    const imperial = submit({ weight: 900 }, { system: 'imperial' });
    expect(imperial).toEqual({ ok: false, errors: { weight: 'Enter a weight between 44.1 and 881.8 lb.' } });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -80, 0, 1e308])('rejects a weight of %p', (weight) => {
    expect(submit({ weight }).ok).toBe(false);
  });

  it('trims notes, stores blank notes as null and limits their length', () => {
    expect(submit({ weight: 80, notes: '  felt good  ' })).toMatchObject({ ok: true, input: { notes: 'felt good' } });
    expect(submit({ weight: 80, notes: '   ' })).toMatchObject({ ok: true, input: { notes: null } });
    expect(submit({ weight: 80, notes: 'x'.repeat(MEASUREMENT_LIMITS.notes) }).ok).toBe(true);
    expect(submit({ weight: 80, notes: 'x'.repeat(MEASUREMENT_LIMITS.notes + 1) })).toEqual({
      ok: false,
      errors: { notes: 'Use 500 characters or fewer.' },
    });
  });

  it('always builds input the repository schema accepts', () => {
    const samples: Partial<MeasurementFormValues>[] = [
      { weight: 20 },
      { weight: 399.999 },
      { bodyFat: 2 },
      { waist: 300 },
      { weight: 55.55, bodyFat: 33.33, waist: 66.66, notes: 'ok' },
    ];
    for (const s of samples) {
      const result = submit(s);
      expect(result.ok).toBe(true);
      if (result.ok) expect(MeasurementInputSchema.safeParse(result.input).success).toBe(true);
    }
  });
});

describe('measurementFormChanged', () => {
  it('ignores note whitespace and notices value changes', () => {
    const initial = formFromMeasurement(record(), 'metric', false);
    expect(measurementFormChanged({ ...initial }, initial)).toBe(false);
    expect(measurementFormChanged({ ...initial, notes: ' Morning ' }, initial)).toBe(false);
    expect(measurementFormChanged({ ...initial, weight: 80.1 }, initial)).toBe(true);
    expect(measurementFormChanged({ ...initial, waist: null }, initial)).toBe(true);
  });
});

describe('measurementSummary', () => {
  it('lists what was measured, in the person’s units', () => {
    expect(measurementSummary(record(), 'metric', false)).toBe('80 kg · 18.4% body fat · 84.5 cm waist');
    expect(measurementSummary(record({ bodyFatPct: null }), 'imperial', false)).toBe('176.4 lb · 33.3 in waist');
  });

  it('hides the weight number when asked', () => {
    const text = measurementSummary(record(), 'metric', true);
    expect(text).toBe('Weight hidden · 18.4% body fat · 84.5 cm waist');
    expect(text).not.toMatch(/80/);
  });

  it('is empty when nothing was measured', () => {
    expect(measurementSummary(record({ weightKg: null, bodyFatPct: null, waistCm: null }), 'metric', false)).toBe('');
  });
});

describe('progress overview', () => {
  it('starts each range on the right day, counting today', () => {
    expect(rangeStart('month', DAY)).toBe('2026-11-17');
    expect(rangeStart('quarter', DAY)).toBe('2026-09-17');
    expect(rangeStart('year', DAY)).toBe('2025-12-17');
    // 2028 is a leap year: 364 days before 1 March 2028 is 3 March 2027.
    expect(rangeStart('year', assertDayKey('2028-03-01'))).toBe('2027-03-03');
    for (const r of PROGRESS_RANGES) expect(rangeWeeks(r)).toBeGreaterThan(0);
  });

  it('plots weigh-ins from the range start and smooths with earlier history', () => {
    const ms = [
      record({ id: 'a', dayKey: assertDayKey('2026-12-01'), weightKg: 82 }),
      record({ id: 'b', dayKey: assertDayKey('2026-12-10'), weightKg: null }),
      record({ id: 'c', dayKey: assertDayKey('2026-12-14'), weightKg: 80 }),
      record({ id: 'd', dayKey: assertDayKey('2026-12-16'), weightKg: 79.5 }),
    ];
    const { points, trend } = weightPoints(ms, assertDayKey('2026-12-14'), 'metric');
    expect(trend).toHaveLength(3);
    expect(points.map((p) => [p.x, p.y])).toEqual([
      [0, 80],
      [2, 79.5],
    ]);
    // The trend remembers the heavier weigh-in before the range.
    expect(points[0]!.trend).toBeGreaterThan(80);
  });

  it('plots nothing without weigh-ins', () => {
    expect(weightPoints([record({ weightKg: null })], DAY, 'metric')).toEqual({ points: [], trend: [] });
  });

  it.each([
    [null, 'metric', null],
    [Number.NaN, 'metric', null],
    [0, 'metric', 'Steady over the last 3 weeks'],
    [0.049, 'metric', 'Steady over the last 3 weeks'],
    [-0.049, 'metric', 'Steady over the last 3 weeks'],
    [-0.4, 'metric', 'Down 0.4 kg a week'],
    [0.5, 'imperial', 'Up 1.1 lb a week'],
  ] as const)('describes a rate of %p (%s) neutrally', (rate, system, text) => {
    expect(describeRate(rate, system)).toBe(text);
  });

  it('averages only days that have data', () => {
    const n = (energy_kcal?: number, protein_g?: number): Nutrients => ({ ...(energy_kcal !== undefined && { energy_kcal }), ...(protein_g !== undefined && { protein_g }) }) as Nutrients;
    const summaries = new Map<DayKey, { nutrients: Nutrients; entries: number }>([
      [assertDayKey('2026-12-10'), { nutrients: n(2000, 120), entries: 4 }],
      [assertDayKey('2026-12-11'), { nutrients: n(2400), entries: 2 }],
      [assertDayKey('2026-12-12'), { nutrients: n(0, 0), entries: 0 }],
    ]);
    const water = new Map<DayKey, number>([
      [assertDayKey('2026-12-10'), 2000],
      [assertDayKey('2026-12-11'), 0],
      [assertDayKey('2026-12-12'), 3000],
    ]);
    expect(nutritionAverages(summaries, water)).toEqual({ loggedDays: 2, avgKcal: 2200, avgProteinG: 120, waterDays: 2, avgWaterMl: 2500 });
  });

  it('returns nulls rather than zeros when nothing was logged', () => {
    expect(nutritionAverages(new Map(), new Map())).toEqual({ loggedDays: 0, avgKcal: null, avgProteinG: null, waterDays: 0, avgWaterMl: null });
  });
});
