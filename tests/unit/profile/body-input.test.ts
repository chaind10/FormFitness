import {
  birthDateToParts,
  heightToFields,
  parseBirthDate,
  parseHeight,
  parseWeight,
  weightToField,
} from '@/features/profile/logic/body-input';
import { convertDraftUnits, draftFromProfile, validateDraft, weightChanged, type DetailsDraft } from '@/features/profile/logic/details-draft';
import { ProfileUpdateSchema } from '@/features/profile/schemas';
import { createDefaultProfile } from '@/features/profile/types';
import { assertDayKey } from '@/utils/dates';

const TODAY = assertDayKey('2026-12-16');
const date = (day: string, month: string, year: string) => parseBirthDate({ day, month, year }, TODAY);

describe('parseBirthDate', () => {
  it('treats three empty fields as not provided', () => {
    expect(date('', ' ', '')).toEqual({ value: null, error: null });
  });

  it('asks for every part once one is filled', () => {
    expect(date('14', '', '')).toEqual({ value: null, error: 'Enter the day, month and year.' });
    expect(date('', '3', '1994')).toMatchObject({ error: 'Enter the day, month and year.' });
  });

  it('builds a padded day key', () => {
    expect(date('4', '3', '1994')).toEqual({ value: '1994-03-04', error: null });
    expect(date(' 04 ', '03', '1994')).toEqual({ value: '1994-03-04', error: null });
  });

  it.each([
    ['31', '4', '1994', 'Enter a valid date.'],
    ['29', '2', '2023', 'Enter a valid date.'],
    ['0', '1', '1994', 'Enter a valid date.'],
    ['1', '13', '1994', 'Month must be between 1 and 12.'],
    ['1', '0', '1994', 'Month must be between 1 and 12.'],
    ['1', '1', '94', 'Enter a valid date, for example 14 3 1994.'],
    ['1', '1', '1899', 'Enter a valid date.'],
    ['1.5', '1', '1994', 'Enter a valid date, for example 14 3 1994.'],
    ['-1', '1', '1994', 'Enter a valid date, for example 14 3 1994.'],
    ['1e1', '1', '1994', 'Enter a valid date, for example 14 3 1994.'],
    ['99999', '1', '1994', 'Enter a valid date, for example 14 3 1994.'],
    ['17', '12', '2026', 'Your date of birth can\'t be in the future.'],
  ])('rejects %s/%s/%s', (d, m, y, error) => {
    expect(date(d, m, y)).toEqual({ value: null, error });
  });

  it('accepts 29 February in a leap year', () => {
    expect(date('29', '2', '2000').value).toBe('2000-02-29');
  });

  it('enforces the minimum age on the exact birthday boundary', () => {
    expect(date('16', '12', '2013').value).toBe('2013-12-16');
    expect(date('17', '12', '2013')).toMatchObject({ value: null, error: 'FORM is available for people aged 13 and over.' });
    // A leap-day birthday counts from 28 February in other years.
    expect(parseBirthDate({ day: '29', month: '2', year: '2012' }, assertDayKey('2025-02-28')).value).toBe('2012-02-29');
    expect(parseBirthDate({ day: '29', month: '2', year: '2012' }, assertDayKey('2025-02-27')).error).toMatch(/13 and over/);
  });

  it('rejects implausible ages', () => {
    expect(date('1', '1', '1920')).toEqual({ value: null, error: 'Check the year you were born.' });
    expect(date('17', '12', '1926').value).toBe('1926-12-17');
  });

  it('round-trips through the form fields', () => {
    expect(birthDateToParts(assertDayKey('1994-03-04'))).toEqual({ day: '4', month: '3', year: '1994' });
    expect(birthDateToParts(null)).toEqual({ day: '', month: '', year: '' });
    expect(parseBirthDate(birthDateToParts(assertDayKey('1994-03-04')), TODAY).value).toBe('1994-03-04');
  });
});

describe('parseHeight', () => {
  it('reads centimetres with either decimal separator', () => {
    expect(parseHeight({ cm: '178', feet: '', inches: '' }, 'metric')).toEqual({ value: 178, error: null });
    expect(parseHeight({ cm: '178,46', feet: '', inches: '' }, 'metric')).toEqual({ value: 178.5, error: null });
    expect(parseHeight({ cm: '', feet: '5', inches: '9' }, 'metric')).toEqual({ value: null, error: null });
  });

  it('reads feet and inches, with either part left blank', () => {
    expect(parseHeight({ cm: '', feet: '5', inches: '9' }, 'imperial').value).toBeCloseTo(175.3, 1);
    expect(parseHeight({ cm: '', feet: '6', inches: '' }, 'imperial').value).toBeCloseTo(182.9, 1);
    expect(parseHeight({ cm: '', feet: '', inches: '' }, 'imperial')).toEqual({ value: null, error: null });
  });

  it.each([
    [{ cm: 'tall', feet: '', inches: '' }, 'metric', 'Enter your height in centimetres.'],
    [{ cm: '99.9', feet: '', inches: '' }, 'metric', 'Height must be between 100 and 250 cm.'],
    [{ cm: '250.1', feet: '', inches: '' }, 'metric', 'Height must be between 100 and 250 cm.'],
    [{ cm: '-170', feet: '', inches: '' }, 'metric', 'Height must be between 100 and 250 cm.'],
    [{ cm: '', feet: '5', inches: '12' }, 'imperial', 'Enter feet and inches, for example 5 ft 9 in.'],
    [{ cm: '', feet: '5.5', inches: '0' }, 'imperial', 'Enter feet and inches, for example 5 ft 9 in.'],
    [{ cm: '', feet: '-5', inches: '0' }, 'imperial', 'Enter feet and inches, for example 5 ft 9 in.'],
    [{ cm: '', feet: '2', inches: '0' }, 'imperial', 'Height must be between 3 ft 4 in and 8 ft 2 in.'],
    [{ cm: '', feet: '9', inches: '0' }, 'imperial', 'Height must be between 3 ft 4 in and 8 ft 2 in.'],
  ] as const)('rejects %o (%s)', (fields, system, error) => {
    expect(parseHeight(fields, system)).toEqual({ value: null, error });
  });

  it('accepts the exact limits', () => {
    expect(parseHeight({ cm: '100', feet: '', inches: '' }, 'metric').value).toBe(100);
    expect(parseHeight({ cm: '250', feet: '', inches: '' }, 'metric').value).toBe(250);
  });

  it('fills both unit forms from a stored height', () => {
    expect(heightToFields(175.3)).toEqual({ cm: '175', feet: '5', inches: '9' });
    expect(heightToFields(null)).toEqual({ cm: '', feet: '', inches: '' });
  });
});

describe('parseWeight', () => {
  it('reads kilograms and pounds and stores kilograms', () => {
    expect(parseWeight('80', 'metric')).toEqual({ value: 80, error: null });
    expect(parseWeight('176.4', 'imperial').value).toBeCloseTo(80.01, 2);
    expect(parseWeight('  ', 'metric')).toEqual({ value: null, error: null });
  });

  it.each([
    ['0', 'metric', 'Enter your weight as a number.'],
    ['-80', 'metric', 'Enter your weight as a number.'],
    ['eighty', 'metric', 'Enter your weight as a number.'],
    ['19.9', 'metric', 'Weight must be between 20 and 400 kg.'],
    ['400.1', 'metric', 'Weight must be between 20 and 400 kg.'],
    ['44', 'imperial', 'Weight must be between 44 and 882 lb.'],
    ['900', 'imperial', 'Weight must be between 44 and 882 lb.'],
    ['1'.repeat(400), 'metric', 'Enter your weight as a number.'],
  ] as const)('rejects %p (%s)', (text, system, error) => {
    expect(parseWeight(text, system)).toEqual({ value: null, error });
  });

  it('formats a stored weight for the field', () => {
    expect(weightToField(80, 'metric')).toBe('80');
    expect(weightToField(80, 'imperial')).toBe('176.4');
    expect(weightToField(null, 'imperial')).toBe('');
  });
});

describe('details draft', () => {
  const profile = {
    ...createDefaultProfile('11111111-1111-4111-8111-111111111111', '2026-12-16T09:00:00.000Z'),
    dateOfBirth: assertDayKey('1994-03-04'),
    heightCm: 178,
    equipment: ['barbell', 'dumbbell'] as const,
    trainingDaysPerWeek: 4,
  };
  const draft = (extra: Partial<DetailsDraft> = {}): DetailsDraft => ({ ...draftFromProfile({ ...profile, equipment: [...profile.equipment] }, 80), ...extra });

  it('validates into a patch the profile schema accepts', () => {
    const { errors, value } = validateDraft(draft({ limitations: '  Left knee  ' }), TODAY);
    expect(errors).toEqual({});
    expect(value?.weightKg).toBe(80);
    expect(value?.patch).toMatchObject({ dateOfBirth: '1994-03-04', heightCm: 178, limitations: 'Left knee', trainingDaysPerWeek: 4 });
    expect(ProfileUpdateSchema.safeParse(value?.patch).success).toBe(true);
  });

  it('collects every field error at once', () => {
    const { errors, value } = validateDraft(
      draft({ birth: { day: '31', month: '2', year: '1994' }, height: { cm: '20', feet: '', inches: '' }, weight: 'x', limitations: 'y'.repeat(1001) }),
      TODAY,
    );
    expect(value).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['birth', 'height', 'limitations', 'weight']);
  });

  it('drops duplicates and an impossible training-day count', () => {
    const { value } = validateDraft(draft({ equipment: ['barbell', 'barbell', 'bench'], trainingDaysPerWeek: 9 }), TODAY);
    expect(value?.patch.equipment).toEqual(['barbell', 'bench']);
    expect(value?.patch.trainingDaysPerWeek).toBeNull();
  });

  it('converts typed values when units change, and back again without drift', () => {
    const metric = draft();
    const imperial = convertDraftUnits(metric, 'imperial');
    expect(imperial).toMatchObject({ unitSystem: 'imperial', weight: '176.4', height: { feet: '5', inches: '10' } });
    const back = convertDraftUnits(imperial, 'metric');
    expect(back.weight).toBe('80');
    expect(back.height.cm).toBe('178');
    expect(convertDraftUnits(metric, 'metric')).toBe(metric);
  });

  it('keeps unparseable input as typed when switching units', () => {
    const typed = draft({ weight: '80kg?', height: { cm: 'abc', feet: '', inches: '' } });
    const switched = convertDraftUnits(typed, 'imperial');
    expect(switched.weight).toBe('80kg?');
    expect(switched.height.cm).toBe('abc');
  });

  it('only records a new weight when it really changed', () => {
    expect(weightChanged(null, 80)).toBe(false);
    expect(weightChanged(80, null)).toBe(true);
    expect(weightChanged(80.04, 80)).toBe(false);
    expect(weightChanged(80.05, 80)).toBe(true);
    expect(weightChanged(79.9, 80)).toBe(true);
  });
});
