import getAllMonthMoments, { ilMoment, ISRAEL_TIMEZONE, parseDateOrFallback, safeMoment } from './dates';

describe('ilMoment', () => {
  test('exposes the Israeli timezone', () => {
    expect(ISRAEL_TIMEZONE).toBe('Asia/Jerusalem');
  });

  test('parses date-only strings as midnight in Israel, independent of process TZ', () => {
    expect(ilMoment('2024-03-31').toISOString()).toBe('2024-03-30T21:00:00.000Z');
    expect(ilMoment('2024-12-01').toISOString()).toBe('2024-11-30T22:00:00.000Z');
  });

  test('preserves instants provided as Date or ISO strings', () => {
    const date = new Date('2024-01-01T12:34:56.000Z');

    expect(ilMoment(date).toISOString()).toBe('2024-01-01T12:34:56.000Z');
    expect(ilMoment('2024-01-01T12:34:56.000Z').toISOString()).toBe('2024-01-01T12:34:56.000Z');
    expect(ilMoment('2024-01-01T12:34:56+02:00').toISOString()).toBe('2024-01-01T10:34:56.000Z');
  });

  test('parses strict formatted dates in Israel', () => {
    expect(ilMoment('31/03/2024', 'DD/MM/YYYY', true).toISOString()).toBe('2024-03-30T21:00:00.000Z');
    expect(ilMoment('31-03-2024', 'DD/MM/YYYY', true).isValid()).toBe(false);
  });

  test('handles DST boundaries', () => {
    expect(ilMoment('2024-03-29').toISOString()).toBe('2024-03-28T22:00:00.000Z');
    expect(ilMoment('2024-03-30').toISOString()).toBe('2024-03-29T21:00:00.000Z');
    expect(ilMoment('2024-10-27').toISOString()).toBe('2024-10-26T21:00:00.000Z');
    expect(ilMoment('2024-10-28').toISOString()).toBe('2024-10-27T22:00:00.000Z');
  });

  test('supports max and min statics', () => {
    const earlier = ilMoment('2024-01-01');
    const later = ilMoment('2024-02-01');

    expect(ilMoment.max(earlier, later).toISOString()).toBe(later.toISOString());
    expect(ilMoment.min(earlier, later).toISOString()).toBe(earlier.toISOString());
  });

  test('supports object input', () => {
    expect(ilMoment({ year: 2024, month: 0, day: 1 }).format('YYYY-MM-DD')).toBe('2024-01-01');
  });
});

describe('safeMoment and parseDateOrFallback', () => {
  test('returns undefined for missing and invalid dates', () => {
    expect(safeMoment(undefined)).toBeUndefined();
    expect(safeMoment(null)).toBeUndefined();
    expect(safeMoment('')).toBeUndefined();
    expect(safeMoment('not-a-date', 'DD/MM/YYYY')).toBeUndefined();
    expect(parseDateOrFallback(null, 'DD/MM/YYYY')).toBeUndefined();
  });

  test('parses valid formatted dates in Israel time', () => {
    expect(safeMoment('31/03/2024', 'DD/MM/YYYY')?.toISOString()).toBe('2024-03-30T21:00:00.000Z');
    expect(parseDateOrFallback('31/03/2024', 'DD/MM/YYYY')).toBe('2024-03-30T21:00:00.000Z');
  });

  test('falls back only when the primary date is missing or invalid', () => {
    expect(parseDateOrFallback(undefined, 'DD/MM/YYYY', '01/04/2024')).toBe('2024-03-31T21:00:00.000Z');
    expect(parseDateOrFallback('bad', 'DD/MM/YYYY', '01/04/2024')).toBe('2024-03-31T21:00:00.000Z');
    expect(parseDateOrFallback('31/03/2024', 'DD/MM/YYYY', '01/04/2024')).toBe('2024-03-30T21:00:00.000Z');
    expect(parseDateOrFallback('bad', 'DD/MM/YYYY', 'also-bad')).toBeUndefined();
  });
});

describe('getAllMonthMoments', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2024-03-10T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('returns month starts in Israel time from the start date to the current month', () => {
    const months = getAllMonthMoments('2024-01-15');

    expect(months.map(month => month.toISOString())).toEqual([
      '2023-12-31T22:00:00.000Z',
      '2024-01-31T22:00:00.000Z',
      '2024-02-29T22:00:00.000Z',
    ]);
  });

  test('includes future months when requested', () => {
    const months = getAllMonthMoments('2024-01-15', 1);

    expect(months.map(month => month.toISOString())).toEqual([
      '2023-12-31T22:00:00.000Z',
      '2024-01-31T22:00:00.000Z',
      '2024-02-29T22:00:00.000Z',
      '2024-03-31T21:00:00.000Z',
    ]);
  });
});
