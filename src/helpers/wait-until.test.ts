import { raceTimeout, TimeoutError, waitUntil } from './waiting';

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

  test('clears its timeout and poll timers after resolving', async () => {
    jest.useFakeTimers();
    try {
      let calls = 0;
      const promise = waitUntil(
        () => {
          calls += 1;
          return Promise.resolve(calls === 2 ? 'ready' : undefined);
        },
        'ready value',
        1000,
        10,
      );

      await jest.advanceTimersByTimeAsync(10);
      await expect(promise).resolves.toBe('ready');
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  test('clears the poll timer and stops polling after timing out', async () => {
    jest.useFakeTimers();
    try {
      let calls = 0;
      const promise = waitUntil(
        () => {
          calls += 1;
          return Promise.resolve(undefined);
        },
        'never resolves',
        30,
        10,
      );
      const assertion = expect(promise).rejects.toBeInstanceOf(TimeoutError);

      await jest.advanceTimersByTimeAsync(30);
      await assertion;
      const callsAtTimeout = calls;
      await jest.advanceTimersByTimeAsync(200);

      expect(calls).toBe(callsAtTimeout);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  test('clears the timeout timer when raceTimeout settles', async () => {
    jest.useFakeTimers();
    try {
      await expect(raceTimeout(1000, Promise.resolve('ok'))).resolves.toBe('ok');
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
