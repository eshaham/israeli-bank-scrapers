import { maskIdentifier } from './debug';

describe('maskIdentifier', () => {
  test('keeps only the last 4 characters', () => {
    expect(maskIdentifier('12-345-678901')).toBe('****8901');
    expect(maskIdentifier('+972501234567')).toBe('****4567');
    expect(maskIdentifier(1234567)).toBe('****4567');
  });

  test('fully masks short or missing values', () => {
    expect(maskIdentifier('1234')).toBe('****');
    expect(maskIdentifier('')).toBe('****');
    expect(maskIdentifier(null)).toBe('****');
    expect(maskIdentifier(undefined)).toBe('****');
  });
});
