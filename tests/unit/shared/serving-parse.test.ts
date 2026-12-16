import { parseQuantity, parseServingText } from '@shared/serving-parse.ts';

describe('parseQuantity', () => {
  it.each([
    ['30 g', 30, 'g'],
    ['30g', 30, 'g'],
    ['1.5 oz', 42.52, 'g'],
    ['250 ml', 250, 'ml'],
    ['250ML', 250, 'ml'],
    ['0,5 l', 500, 'ml'],
    ['12 fl oz', 354.88, 'ml'],
    ['1/2 kg', 500, 'g'],
    ['33 cl', 330, 'ml'],
  ])('parses %p', (text, amount, unit) => {
    expect(parseQuantity(text)).toEqual({ amount, unit });
  });

  it.each(['cup', '0 g', '-5 g', '1/0 g', '2 cups', '', '5 bananas', '999999 kg'])('rejects %p', (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});

describe('parseServingText', () => {
  it('prefers the metric amount in parentheses', () => {
    expect(parseServingText('1 cup (240 ml)')).toEqual({ amount: 240, unit: 'ml' });
    expect(parseServingText('2 tbsp (32 g)')).toEqual({ amount: 32, unit: 'g' });
  });

  it('falls back to the leading quantity', () => {
    expect(parseServingText('40 g')).toEqual({ amount: 40, unit: 'g' });
  });

  it('returns null for unparseable or hostile input', () => {
    expect(parseServingText('1 bar')).toBeNull();
    expect(parseServingText(null)).toBeNull();
    expect(parseServingText(undefined)).toBeNull();
    expect(parseServingText('x'.repeat(500))).toBeNull();
  });
});
