import { average, clamp, compactNumber, parseDecimalInput, progressRatio, sum } from '@/utils/numbers';

describe('clamp', () => {
  it('keeps values inside the range and treats NaN as the minimum', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(Number.NaN, 0, 10)).toBe(0);
    expect(clamp(Number.POSITIVE_INFINITY, 0, 10)).toBe(10);
    expect(clamp(Number.NEGATIVE_INFINITY, 0, 10)).toBe(0);
  });
});

describe('parseDecimalInput', () => {
  it.each([
    ['72.5', 72.5],
    ['72,5', 72.5],
    [' 72.5 ', 72.5],
    ['0', 0],
    ['.5', 0.5],
    ['5.', 5],
    ['-3', -3],
    ['1 000', 1000],
    ['007', 7],
  ])('reads %p as %p', (text, value) => {
    expect(parseDecimalInput(text)).toBe(value);
  });

  it.each([null, undefined, '', '   ', 'abc', '1e5', '0x10', '1,2,3', '1.2.3', '--1', '+1', 'Infinity', 'NaN', '1/2', '٣', '12abc', '.', '-'])(
    'rejects %p',
    (text) => {
      expect(parseDecimalInput(text)).toBeNull();
    },
  );

  it('returns null rather than Infinity for absurdly long input', () => {
    expect(parseDecimalInput('9'.repeat(400))).toBeNull();
  });
});

describe('progressRatio', () => {
  it('needs a meaningful target', () => {
    expect(progressRatio(50, 100)).toBe(0.5);
    expect(progressRatio(150, 100)).toBe(1.5);
    for (const target of [null, undefined, 0, -10, Number.NaN, Number.POSITIVE_INFINITY]) expect(progressRatio(50, target)).toBeNull();
  });

  it('never goes below zero', () => {
    expect(progressRatio(-20, 100)).toBe(0);
    expect(progressRatio(Number.NaN, 100)).toBe(0);
  });
});

describe('sum and average', () => {
  it('ignore non-finite values', () => {
    expect(sum([1, 2, Number.NaN, Number.POSITIVE_INFINITY, 3])).toBe(6);
    expect(sum([])).toBe(0);
    expect(average([2, 4, Number.NaN])).toBe(3);
    expect(average([])).toBeNull();
    expect(average([Number.NaN])).toBeNull();
  });
});

describe('compactNumber', () => {
  it.each([
    [0, '0'],
    [999.6, '1,000'],
    [9_999, '9,999'],
    [10_000, '10K'],
    [12_345, '12.3K'],
    [123_456, '123K'],
    [1_000_000, '1M'],
    [2_450_000, '2.5M'],
    [-12_345, '-12.3K'],
    [Number.NaN, '—'],
  ])('%p → %p', (value, text) => {
    expect(compactNumber(value)).toBe(text);
  });
});
