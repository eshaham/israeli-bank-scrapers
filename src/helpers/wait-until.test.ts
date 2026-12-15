import { waitUntil } from './waiting';

describe('waitUntil', () => {
  test('resolves with the first truthy value', async () => {
    let calls = 0;
    const result = await waitUntil(
      () => {
        calls += 1;
        return Promise.resolve(calls === 2 ? 'ready' : undefined);
      },
      'ready value',
      250,
      1,
    );

    expect(result).toBe('ready');
    expect(calls).toBe(2);
  });

  test('rejects with the predicate error instead of an empty reason', async () => {
    const error = new Error('predicate failed');

    await expect(waitUntil(() => Promise.reject(error), 'predicate', 250, 1)).rejects.toBe(error);
  });
});
