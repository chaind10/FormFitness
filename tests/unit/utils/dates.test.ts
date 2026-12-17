import {
  addDays,
  ageOn,
  assertDayKey,
  dayKeyToDate,
  dayPartForHour,
  dayRange,
  diffInDays,
  formatDayInHistory,
  formatDayMedium,
  greetingFor,
  isValidDayKey,
  relativeDayLabel,
  relativeDayPhrase,
  startOfWeek,
  toDayKey,
  weekDays,
  weekdayLong,
  weekdayOf,
  type DayKey,
} from '@/utils/dates';

const k = (s: string) => assertDayKey(s);

describe('isValidDayKey', () => {
  it.each(['2026-12-16', '2024-02-29', '2000-02-29', '1999-12-31'])('accepts %s', (v) => {
    expect(isValidDayKey(v)).toBe(true);
  });

  it.each(['2023-02-29', '1900-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '26-12-16', '2026-1-1', '', null, 20261216, '2026-12-16T00:00:00Z'])(
    'rejects %p',
    (v) => {
      expect(isValidDayKey(v)).toBe(false);
    },
  );
});

describe('day arithmetic', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays(k('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(k('2024-02-28'), 1)).toBe('2024-02-29');
    expect(addDays(k('2023-02-28'), 1)).toBe('2023-03-01');
    expect(addDays(k('2026-03-01'), -1)).toBe('2026-02-28');
    expect(addDays(k('2026-01-01'), 365)).toBe('2027-01-01');
  });

  it('is immune to daylight-saving transitions', () => {
    // US DST starts 2026-03-08 and ends 2026-11-01; EU on 2026-03-29 and 2026-10-25.
    for (const day of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) {
      expect(addDays(addDays(k(day), 1), -1)).toBe(day);
      expect(diffInDays(k(day), addDays(k(day), 1))).toBe(1);
    }
  });

  it('rejects fractional offsets', () => {
    expect(() => addDays(k('2026-01-01'), 0.5)).toThrow();
  });

  it('diffs days', () => {
    expect(diffInDays(k('2026-12-16'), k('2026-12-16'))).toBe(0);
    expect(diffInDays(k('2026-12-16'), k('2026-12-09'))).toBe(-7);
    expect(diffInDays(k('2024-01-01'), k('2025-01-01'))).toBe(366);
  });

  it('builds inclusive ranges', () => {
    expect(dayRange(k('2026-12-30'), k('2027-01-02'))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(dayRange(k('2026-12-02'), k('2026-12-01'))).toEqual([]);
    expect(() => dayRange(k('2000-01-01'), k('2026-01-01'))).toThrow();
  });
});

describe('weeks', () => {
  it('computes weekdays and week starts', () => {
    expect(weekdayOf(k('2026-12-16'))).toBe(3); // Wednesday
    expect(startOfWeek(k('2026-12-16'), 1)).toBe('2026-12-14');
    expect(startOfWeek(k('2026-12-16'), 0)).toBe('2026-12-13');
    expect(startOfWeek(k('2026-12-14'), 1)).toBe('2026-12-14');
    expect(startOfWeek(k('2026-12-13'), 1)).toBe('2026-12-07');
  });

  it('returns seven consecutive days', () => {
    const days = weekDays(k('2027-01-01'), 1);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-12-28');
    expect(days[6]).toBe('2027-01-03');
  });
});

describe('toDayKey / dayKeyToDate', () => {
  it('uses local calendar components', () => {
    expect(toDayKey(new Date(2026, 11, 16, 23, 59))).toBe('2026-12-16');
    expect(toDayKey(new Date(2026, 11, 17, 0, 0))).toBe('2026-12-17');
    const d = dayKeyToDate(k('2026-12-16'));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 16, 0]);
  });

  it('rejects invalid dates', () => {
    expect(() => toDayKey(new Date('nope'))).toThrow();
  });
});

describe('ageOn', () => {
  it('counts completed years', () => {
    expect(ageOn(k('2000-12-16'), k('2026-12-16'))).toBe(26);
    expect(ageOn(k('2000-12-17'), k('2026-12-16'))).toBe(25);
    expect(ageOn(k('2008-12-17'), k('2026-12-16'))).toBe(17);
  });

  it('handles leap-day birthdays', () => {
    expect(ageOn(k('2008-02-29'), k('2026-02-27'))).toBe(17);
    expect(ageOn(k('2008-02-29'), k('2026-02-28'))).toBe(18);
    expect(ageOn(k('2008-02-29'), k('2028-02-28'))).toBe(19);
    expect(ageOn(k('2008-02-29'), k('2028-02-29'))).toBe(20);
  });
});

describe('greetings and labels', () => {
  it('maps hours to day parts', () => {
    expect(dayPartForHour(4)).toBe('night');
    expect(dayPartForHour(5)).toBe('morning');
    expect(dayPartForHour(12)).toBe('afternoon');
    expect(dayPartForHour(17)).toBe('evening');
    expect(dayPartForHour(22)).toBe('night');
  });

  it('personalises greetings and tolerates missing names', () => {
    expect(greetingFor(new Date(2026, 0, 1, 8), 'Alex')).toBe('Good morning, Alex.');
    expect(greetingFor(new Date(2026, 0, 1, 19), '  ')).toBe('Good evening.');
    expect(greetingFor(new Date(2026, 0, 1, 2), null)).toBe('Hello.');
  });

  it('labels relative days', () => {
    const today = k('2026-12-16') as DayKey;
    expect(relativeDayLabel(today, today)).toBe('Today');
    expect(relativeDayLabel(k('2026-12-15'), today)).toBe('Yesterday');
    expect(relativeDayLabel(k('2026-12-17'), today)).toBe('Tomorrow');
    expect(relativeDayLabel(k('2026-12-10'), today, 'en-US')).toMatch(/Dec/);
  });
});

describe('history and sentence labels', () => {
  const today = k('2026-12-16');

  it('shows the weekday within the current year and the year otherwise', () => {
    expect(formatDayInHistory(k('2026-12-14'), today, 'en-US')).toBe('Mon, Dec 14');
    expect(formatDayInHistory(k('2026-01-01'), today, 'en-US')).toBe('Thu, Jan 1');
    expect(formatDayInHistory(k('2025-12-31'), today, 'en-US')).toBe('Dec 31, 2025');
    expect(formatDayInHistory(k('2027-01-02'), today, 'en-US')).toBe('Jan 2, 2027');
  });

  it('lowercases relative words inside a sentence, but not dates', () => {
    expect(relativeDayPhrase(today, today, 'en-US')).toBe('today');
    expect(relativeDayPhrase(k('2026-12-15'), today, 'en-US')).toBe('yesterday');
    expect(relativeDayPhrase(k('2026-12-17'), today, 'en-US')).toBe('tomorrow');
    expect(relativeDayPhrase(k('2026-12-10'), today, 'en-US')).toBe('Thu, Dec 10');
  });

  it('crosses year boundaries correctly', () => {
    expect(relativeDayPhrase(k('2026-12-31'), k('2027-01-01'), 'en-US')).toBe('yesterday');
    expect(relativeDayPhrase(k('2028-02-29'), k('2028-03-01'), 'en-US')).toBe('yesterday');
  });

  it('writes the medium date with the weekday, as under the Today title', () => {
    expect(formatDayMedium(k('2026-12-16'), 'en-US')).toBe('Wednesday, Dec 16');
    expect(formatDayMedium(k('2028-02-29'), 'en-US')).toBe('Tuesday, Feb 29');
  });

  it('names every weekday, starting from Sunday', () => {
    expect(([0, 1, 2, 3, 4, 5, 6] as const).map((d) => weekdayLong(d, 'en-US'))).toEqual([
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ]);
  });
});
