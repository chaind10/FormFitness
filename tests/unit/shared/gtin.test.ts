import { expandUpcE, gs1CheckDigit, hasValidCheckDigit, normalizeBarcode } from '@shared/gtin.ts';

describe('gs1CheckDigit', () => {
  it('computes EAN-13 check digits', () => {
    expect(gs1CheckDigit('301762042200')).toBe(3); // Nutella 3017620422003
    expect(gs1CheckDigit('400638133393')).toBe(1); // 4006381333931
  });

  it('computes UPC-A and EAN-8 check digits', () => {
    expect(gs1CheckDigit('03600029145')).toBe(2); // 036000291452
    expect(gs1CheckDigit('9638507')).toBe(4); // 96385074
  });

  it('rejects non-digit input', () => {
    expect(() => gs1CheckDigit('12a4')).toThrow();
  });
});

describe('hasValidCheckDigit', () => {
  it.each(['3017620422003', '036000291452', '96385074', '00012345600012'])('accepts %s', (code) => {
    expect(hasValidCheckDigit(code)).toBe(true);
  });

  it.each(['3017620422004', '', '1', 'abcdefgh'])('rejects %p', (code) => {
    expect(hasValidCheckDigit(code)).toBe(false);
  });
});

describe('expandUpcE', () => {
  it('expands UPC-E codes ending in 0-2 / 3 / 4 / 5-9', () => {
    expect(expandUpcE('04252614')).toBe('042100005264'); // last digit 1
    expect(expandUpcE('01234505')).toBe('012000003455'); // last digit 0
    expect(expandUpcE('01234531')).toBe('012300000451'); // last digit 3
    expect(expandUpcE('01234543')).toBe('012340000053'); // last digit 4
    expect(expandUpcE('01234572')).toBe('012345000072'); // last digit 7
    for (const upcE of ['04252614', '01234505', '01234531', '01234543', '01234572']) {
      expect(hasValidCheckDigit(expandUpcE(upcE)!)).toBe(true);
    }
  });

  it('rejects UPC-E codes whose check digit does not match the expansion', () => {
    expect(expandUpcE('01234506')).toBeNull();
  });

  it('returns null for codes that are not UPC-E', () => {
    expect(expandUpcE('96385074')).toBeNull(); // starts with 9
    expect(expandUpcE('0425261')).toBeNull(); // too short
  });
});

describe('normalizeBarcode', () => {
  it('normalises UPC-A to a 13-digit canonical form', () => {
    expect(normalizeBarcode('036000291452')).toEqual({
      canonical: '0036000291452',
      candidates: ['0036000291452', '036000291452'],
    });
  });

  it('strips spaces and dashes', () => {
    expect(normalizeBarcode(' 3017-6204 22003 ')?.canonical).toBe('3017620422003');
  });

  it('accepts EAN-8', () => {
    expect(normalizeBarcode('96385074')?.candidates).toContain('96385074');
  });

  it('accepts GTIN-14 with a leading zero', () => {
    expect(normalizeBarcode('00012345600012')?.candidates).toEqual(['00012345600012', '0012345600012']);
  });

  it.each([
    ['bad checksum', '3017620422004'],
    ['letters', 'ABC123456789'],
    ['too long', '123456789012345'],
    ['empty', ''],
    ['wrong length', '12345'],
    ['sql injection attempt', "1' OR '1'='1"],
    ['path traversal', '../../etc/passwd'],
  ])('rejects %s', (_label, code) => {
    expect(normalizeBarcode(code)).toBeNull();
  });

  it('rejects non-string input defensively', () => {
    expect(normalizeBarcode(123 as unknown as string)).toBeNull();
  });
});
