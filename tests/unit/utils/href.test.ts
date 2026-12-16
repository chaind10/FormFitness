import { computeEntry, computeRecipeNutrition } from '@/features/nutrition/logic/nutrients';
import { DataUnavailableError, friendlyError, InputRangeError } from '@/utils/errors';
import { safeInternalHref } from '@/utils/href';
import { cloneJson, createId, isUuid } from '@/utils/ids';

describe('safeInternalHref', () => {
  it.each(['/', '/nutrition', '/train', '/workout/active', '/exercises/abc-123?tab=history', '/nutrition?day=2026-12-16&meal=lunch', '/profile/sync'])(
    'follows the in-app path %p',
    (href) => {
      expect(safeInternalHref(href)).toBe(href);
    },
  );

  it.each([
    // Other sites and apps
    'https://evil.example',
    'http://evil.example/nutrition',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'mailto:someone@example.com',
    'tel:+15550100',
    'sms:+15550100',
    'intent://scan/#Intent;scheme=zxing;end',
    'form://profile',
    'exp://127.0.0.1:8081',
    // Script and data URLs
    'javascript:alert(1)',
    '/javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    // Path tricks
    '/../secret',
    '/profile/../../etc/passwd',
    '/%2e%2e/secret',
    '/%2F%2Fevil.example',
    '/@evil.example',
    '/nutrition#fragment',
    '/profile/<script>',
    '/a b',
    '/nutrition\n/evil',
    '/nutrition\u0000',
    '/ｎｕｔｒｉｔｉｏｎ',
    '/(signed-in)/(app)/profile',
    // Not paths at all
    'nutrition',
    '',
    ' /nutrition',
    '/' + 'a'.repeat(200),
  ])('rejects %p', (href) => {
    expect(safeInternalHref(href)).toBeNull();
  });

  it.each([null, undefined, 42, {}, ['/nutrition'], { pathname: '/nutrition' }, true])('rejects the non-string %p', (href) => {
    expect(safeInternalHref(href)).toBeNull();
  });

  it('accepts a path at the length limit', () => {
    const href = '/' + 'a'.repeat(199);
    expect(safeInternalHref(href)).toBe(href);
  });
});

describe('friendlyError', () => {
  const named = (name: string, message: string) => Object.assign(new Error(message), { name });

  it('shows messages written for people', () => {
    for (const name of ['ValidationError', 'NotFoundError', 'SessionError', 'EstimateInputError', 'AuthFlowError', 'AvatarError', 'ExportShareError']) {
      expect(friendlyError(named(name, ' Check the amount. '), 'fallback')).toBe('Check the amount.');
    }
  });

  it('hides internal errors behind the fallback', () => {
    expect(friendlyError(new Error('SQLITE_CONSTRAINT: UNIQUE constraint failed: outbox.row_id'), 'Couldn’t save.')).toBe('Couldn’t save.');
    expect(friendlyError(new TypeError('Cannot read properties of undefined'), 'Couldn’t save.')).toBe('Couldn’t save.');
    expect(friendlyError(named('PostgrestError', 'permission denied for table profiles'), 'Couldn’t save.')).toBe('Couldn’t save.');
  });

  it.each([null, undefined, 'a string', 42, { name: 'ValidationError', message: 'plain object' }])('falls back for the non-error %p', (value) => {
    expect(friendlyError(value, 'fallback')).toBe('fallback');
  });

  it('falls back for a blank message and caps a very long one', () => {
    expect(friendlyError(named('ValidationError', '   '), 'fallback')).toBe('fallback');
    expect(friendlyError(named('ValidationError', 'x'.repeat(10_000)), 'fallback')).toHaveLength(300);
  });

  it('shows input range problems people can fix, which are still RangeErrors', () => {
    const e = new InputRangeError('Add at least one ingredient.');
    expect(e).toBeInstanceOf(RangeError);
    expect(friendlyError(e, 'fallback')).toBe('Add at least one ingredient.');
  });

  it('hides programming range errors', () => {
    expect(friendlyError(new RangeError('Invalid day key: 2026-13-45'), 'fallback')).toBe('fallback');
    expect(friendlyError(new RangeError('Maximum call stack size exceeded'), 'fallback')).toBe('fallback');
  });

  it('explains why this device’s data could not be opened', () => {
    expect(friendlyError(new DataUnavailableError('This data was created by a newer version of FORM. Please update the app.'), 'fallback')).toBe(
      'This data was created by a newer version of FORM. Please update the app.',
    );
  });

  it('shows the real reason a diary amount or recipe was refused', () => {
    const food = { foodId: 'usda:1', source: 'usda', name: 'Oats', brand: null, baseUnit: 'g', nutrientsPer100: {}, servingId: '100g', servingLabel: '100 g', servingAmount: 100, imageUrl: null } as const;
    const refused = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return friendlyError(e, 'fallback');
      }
      return null;
    };
    expect(refused(() => computeEntry(food, 0))).not.toBe('fallback');
    expect(refused(() => computeEntry(food, Number.NaN))).not.toBe('fallback');
    expect(refused(() => computeRecipeNutrition({ servings: 2, cookedWeightG: null, ingredients: [] }))).toBe('Add at least one ingredient.');
    expect(refused(() => computeRecipeNutrition({ servings: 0, cookedWeightG: null, ingredients: [] }))).toBe('A recipe must make between 1 and 100 servings.');
  });
});

describe('ids', () => {
  it('creates distinct v4 UUIDs', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createId()));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(isUuid(id)).toBe(true);
  });

  it.each(['', 'not-a-uuid', '00000000-0000-0000-0000-000000000000', '123e4567-e89b-12d3-a456-42661417400', "1' OR '1'='1", 7, null])('rejects %p', (value) => {
    expect(isUuid(value)).toBe(false);
  });

  it('copies JSON data deeply', () => {
    const original = { a: [{ b: 1 }], c: 'x' };
    const copy = cloneJson(original);
    expect(copy).toEqual(original);
    copy.a[0]!.b = 2;
    expect(original.a[0]!.b).toBe(1);
  });
});
