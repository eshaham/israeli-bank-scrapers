import { getAmountData } from './base-beinleumi-group';

describe('getAmountData', () => {
  test.each<[string, number]>([
    ['6,022.62', 6022.62],
    ['₪ 6,022.62', 6022.62],
    [' - 12,345.67', -12345.67],
    ['          - 1,234.56', -1234.56],
    ['-\u00a0500.00', -500],
    ['-1,234.56', -1234.56],
  ])('parses %j to %d', (raw, expected) => {
    expect(getAmountData(raw)).toBe(expected);
  });

  test.each<string>(['', '   '])('returns NaN for empty or whitespace input %j', raw => {
    expect(getAmountData(raw)).toBeNaN();
  });
});
