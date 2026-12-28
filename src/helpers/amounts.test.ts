import { parseAmount, parseForeignAmount } from './amounts';

const AMOUNT_TEST_CASES: [string, number][] = [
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
  ['   ', Number.NaN],
  ['-', Number.NaN],
  ['abc-5', Number.NaN],
  ['12-34', Number.NaN],
  ['1.2.3', Number.NaN],
  ['1e5', Number.NaN],
  ['not a number', Number.NaN],
];

describe('parseAmount', () => {
  test.each(AMOUNT_TEST_CASES)('parses %j as %d', (input, expected) => {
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

describe('parseForeignAmount', () => {
  test.each(AMOUNT_TEST_CASES)('parses %j as %d or falls back to zero', (input, expected) => {
    expect(parseForeignAmount(input)).toBe(Number.isNaN(expected) ? 0 : expected);
  });

  test('returns zero for null/undefined and non-finite numbers', () => {
    expect(parseForeignAmount(null)).toBe(0);
    expect(parseForeignAmount(undefined)).toBe(0);
    expect(parseForeignAmount(Number.NaN)).toBe(0);
    expect(parseForeignAmount(Number.POSITIVE_INFINITY)).toBe(0);
  });

  test('accepts numeric values', () => {
    expect(parseForeignAmount(0)).toBe(0);
    expect(parseForeignAmount(-1234.56)).toBe(-1234.56);
  });
});
