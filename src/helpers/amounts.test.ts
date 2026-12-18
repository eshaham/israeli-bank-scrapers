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
    ['not a number', Number.NaN],
  ])('parses %j as %d', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });
});
