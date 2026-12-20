import { parseAmount } from './amounts';

describe('parseAmount', () => {
  test.each<[string, number]>([
    ['', Number.NaN],
    ['0', 0],
    ['100.5', 100.5],
    ['-100.5', -100.5],
    ['1,234.56', 1234.56],
    ['1,234,567.89', 1234567.89],
    ['-1,234.56', -1234.56],
    [' - 1,234.56', -1234.56],
    ['\u00a0-1,234.56', -1234.56],
    ['  1,234.56  ', 1234.56],
    ['₪1,234.56', 1234.56],
    ['12,345.67 ₪', 12345.67],
    ['₪ - 12', -12],
    ['(1,234.56)', -1234.56],
    ['1,234.56-', -1234.56],
    ['1,234.56−', -1234.56],
    ['\u200f1,234.56\u200e', 1234.56],
    ['.5', 0.5],
    ['', Number.NaN],
    ['   ', Number.NaN],
    ['-', Number.NaN],
    ['abc-5', Number.NaN],
    ['12-34', Number.NaN],
    ['1.2.3', Number.NaN],
    ['1e5', Number.NaN],
    ['not a number', Number.NaN],
  ])('parses %j as %d', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  test('returns NaN for null and undefined', () => {
    expect(parseAmount(null)).toBeNaN();
    expect(parseAmount(undefined)).toBeNaN();
  });

  test.each<[number, number]>([
    [0, 0],
    [-5, -5],
    [1234.56, 1234.56],
    [Number.NaN, Number.NaN],
    [Number.POSITIVE_INFINITY, Number.NaN],
  ])('accepts numeric input %j', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });
});
