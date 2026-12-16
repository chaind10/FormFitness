import {
  cmToFeetInches,
  feetInchesToCm,
  formatDistance,
  formatDuration,
  formatDurationWords,
  formatHeight,
  formatLength,
  formatNumber,
  formatPace,
  formatSpeed,
  formatVolume,
  formatWeight,
  kgToLb,
  lbToKg,
  lengthFromCm,
  lengthToCm,
  lengthUnitLabel,
  roundTo,
  roundToStep,
  weightFromKg,
  weightToKg,
} from '@/utils/units';

describe('weight conversion', () => {
  it('round-trips user-entered pounds without drift', () => {
    for (const lb of [0, 1, 45, 135, 225, 315, 405, 1000]) {
      expect(roundTo(kgToLb(lbToKg(lb)), 3)).toBe(lb);
      expect(roundTo(weightFromKg(weightToKg(lb, 'imperial'), 'imperial'), 3)).toBe(lb);
    }
  });

  it('is the identity for metric', () => {
    expect(weightToKg(72.5, 'metric')).toBe(72.5);
  });

  it('formats weights', () => {
    expect(formatWeight(72.5, 'metric')).toBe('72.5 kg');
    expect(formatWeight(100, 'imperial')).toBe('220.5 lb');
    expect(formatWeight(null, 'metric')).toBe('—');
    expect(formatWeight(Number.NaN, 'metric')).toBe('—');
  });
});

describe('rounding', () => {
  it('rounds half away from zero despite binary floats', () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(2.5)).toBe(3);
    expect(roundTo(-2.5)).toBe(-3);
    expect(roundTo(-1.005, 2)).toBe(-1.01);
    expect(roundTo(1e-7, 2)).toBe(0);
    expect(Object.is(roundTo(-0.0001, 2), 0)).toBe(true);
    expect(roundTo(123456789.125, 2)).toBe(123456789.13);
    expect(() => roundTo(1, -1)).toThrow();
    expect(() => roundTo(1, 1.5)).toThrow();
  });

  it('rounds to plate increments', () => {
    expect(roundToStep(71.3, 2.5)).toBe(72.5);
    expect(roundToStep(0.2, 2.5)).toBe(0);
    expect(() => roundToStep(10, 0)).toThrow();
    expect(() => roundTo(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('height', () => {
  it('converts to feet and inches with carry', () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(cmToFeetInches(182.88)).toEqual({ feet: 6, inches: 0 });
    expect(cmToFeetInches(152.3)).toEqual({ feet: 5, inches: 0 });
    expect(feetInchesToCm(6, 0)).toBeCloseTo(182.88);
    expect(formatHeight(180, 'imperial')).toBe('5′ 11″');
    expect(formatHeight(180, 'metric')).toBe('180 cm');
  });
});

describe('volume, distance and pace', () => {
  it('formats volumes', () => {
    expect(formatVolume(1500, 'metric')).toBe('1.5 L');
    expect(formatVolume(250, 'metric')).toBe('250 ml');
    expect(formatVolume(2500, 'imperial')).toBe('85 fl oz');
  });

  it('formats distances', () => {
    expect(formatDistance(5000, 'metric')).toBe('5 km');
    expect(formatDistance(400, 'metric')).toBe('400 m');
    expect(formatDistance(1609.344, 'imperial')).toBe('1 mi');
  });

  it('never fabricates pace or speed without both distance and time', () => {
    expect(formatPace(1650, 5000, 'metric')).toBe('05:30 /km');
    expect(formatPace(0, 5000, 'metric')).toBeNull();
    expect(formatPace(1650, 0, 'metric')).toBeNull();
    expect(formatPace(null, 5000, 'metric')).toBeNull();
    expect(formatPace(10, 0.0001, 'metric')).toBeNull();
    expect(formatSpeed(3600, 10000, 'metric')).toBe('10 km/h');
    expect(formatSpeed(undefined, 10000, 'metric')).toBeNull();
  });
});

describe('durations', () => {
  it('formats clock durations', () => {
    expect(formatDuration(120)).toBe('02:00');
    expect(formatDuration(3905)).toBe('1:05:05');
    expect(formatDuration(-5)).toBe('00:00');
    expect(formatDuration(59.9)).toBe('00:59');
  });

  it('formats words', () => {
    expect(formatDurationWords(30)).toBe('1 min');
    expect(formatDurationWords(2700)).toBe('45 min');
    expect(formatDurationWords(3600)).toBe('1 h');
    expect(formatDurationWords(3900)).toBe('1 h 5 min');
    expect(formatDurationWords(0)).toBe('0 min');
  });
});

describe('formatNumber', () => {
  it('groups thousands and handles non-finite values', () => {
    expect(formatNumber(1840, 0, 'en-US')).toBe('1,840');
    expect(formatNumber(Number.NaN)).toBe('—');
  });
});

describe('body lengths', () => {
  it('converts centimetres and inches both ways', () => {
    expect(lengthFromCm(2.54, 'imperial')).toBeCloseTo(1, 12);
    expect(lengthToCm(1, 'imperial')).toBeCloseTo(2.54, 12);
    expect(lengthFromCm(84.5, 'metric')).toBe(84.5);
    expect(lengthToCm(84.5, 'metric')).toBe(84.5);
    expect(lengthToCm(lengthFromCm(84.567, 'imperial'), 'imperial')).toBeCloseTo(84.567, 9);
  });

  it('labels and formats lengths, with a dash for missing values', () => {
    expect(lengthUnitLabel('metric')).toBe('cm');
    expect(lengthUnitLabel('imperial')).toBe('in');
    expect(formatLength(84.5, 'metric')).toBe('84.5 cm');
    expect(formatLength(84.5, 'imperial')).toBe('33.3 in');
    for (const missing of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) expect(formatLength(missing, 'metric')).toBe('—');
  });
});
