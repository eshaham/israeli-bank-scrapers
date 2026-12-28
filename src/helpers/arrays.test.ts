import { chunk } from './arrays';

describe('chunk', () => {
  test('splits an array into chunks', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  test('returns an empty array for an empty input', () => {
    expect(chunk([], 3)).toEqual([]);
  });

  test('rejects a non-positive size', () => {
    expect(() => chunk([1], 0)).toThrow('chunk size must be positive, got 0');
  });
});
