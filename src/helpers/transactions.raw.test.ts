import { getRawTransaction } from './transactions';

describe('getRawTransaction empty value cleanup', () => {
  test('removes empty values from objects', () => {
    expect(getRawTransaction({ a: 1, b: '', c: null, d: undefined, e: [], f: { g: null, h: 2 } })).toEqual({
      a: 1,
      f: { h: 2 },
    });
  });

  test('removes empty values inside arrays instead of leaving placeholders', () => {
    expect(
      getRawTransaction({
        list: [null, undefined, '', [], { empty: null }, { kept: 1 }],
        nested: { inner: { empty: '' } },
      }),
    ).toEqual({
      list: [{ kept: 1 }],
    });
  });

  test('preserves nested arrays and falsy primitive values', () => {
    expect(getRawTransaction({ tags: ['a', 'b'], amount: 0, active: false, matrix: [[1, null], []] })).toEqual({
      tags: ['a', 'b'],
      amount: 0,
      active: false,
      matrix: [[1]],
    });
  });

  test('extends existing raw transactions', () => {
    expect(getRawTransaction({ a: 1 }, { rawTransaction: { b: 2 } })).toEqual([{ b: 2 }, { a: 1 }]);
    expect(getRawTransaction({ a: 1 }, { rawTransaction: [{ b: 2 }] })).toEqual([{ b: 2 }, { a: 1 }]);
  });
});
