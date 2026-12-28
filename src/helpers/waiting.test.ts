import { raceTimeout, randomDelay, runSerial, sleep, TimeoutError, waitUntil } from './waiting';

describe('waitUntil', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('resolves with the first truthy value and clears all timers', async () => {
    const asyncTest = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce('ready');
    const result = waitUntil(asyncTest, 'waiting for ready', 1000, 100);

    await jest.advanceTimersByTimeAsync(100);

    await expect(result).resolves.toBe('ready');
    expect(asyncTest).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test('stops polling after a timeout and leaves no pending timers', async () => {
    const asyncTest = jest.fn().mockResolvedValue(false);
    const result = waitUntil(asyncTest, 'never ready', 300, 100);
    const rejection = expect(result).rejects.toBeInstanceOf(TimeoutError);

    await jest.advanceTimersByTimeAsync(300);
    await rejection;

    const callsAtTimeout = asyncTest.mock.calls.length;
    expect(callsAtTimeout).toBe(3);
    expect(jest.getTimerCount()).toBe(0);

    await jest.advanceTimersByTimeAsync(1000);
    expect(asyncTest).toHaveBeenCalledTimes(callsAtTimeout);
  });

  test('propagates the predicate error and clears the timeout timer', async () => {
    const predicateError = new Error('predicate failed');
    const asyncTest = jest.fn().mockRejectedValue(predicateError);

    await expect(waitUntil(asyncTest, 'predicate error', 1000, 100)).rejects.toBe(predicateError);
    expect(jest.getTimerCount()).toBe(0);
  });

  test('does not start polling after a synchronous timeout of zero', async () => {
    const asyncTest = jest.fn().mockResolvedValue(false);
    const result = waitUntil(asyncTest, 'immediate timeout', 0, 100);
    const rejection = expect(result).rejects.toBeInstanceOf(TimeoutError);

    await jest.advanceTimersByTimeAsync(0);
    await rejection;
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('serial work and delays', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('runSerial runs actions in order', async () => {
    const actions = [jest.fn().mockResolvedValue(1), jest.fn().mockResolvedValue(2)];

    await expect(runSerial(actions)).resolves.toEqual([1, 2]);
    expect(actions[0]).toHaveBeenCalledTimes(1);
    expect(actions[1]).toHaveBeenCalledTimes(1);
  });

  test('sleep resolves after the requested delay', async () => {
    const result = sleep(100);
    await jest.advanceTimersByTimeAsync(100);

    await expect(result).resolves.toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  test('randomDelay uses the requested range', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const result = randomDelay(100, 200);

    await jest.advanceTimersByTimeAsync(150);

    await expect(result).resolves.toBeUndefined();
    jest.restoreAllMocks();
  });
});

describe('raceTimeout', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test('returns undefined when the timeout wins and clears its timer', async () => {
    const result = raceTimeout(100, new Promise(() => undefined));

    await jest.advanceTimersByTimeAsync(100);

    await expect(result).resolves.toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  test('returns the promise value and clears the timeout timer when the promise wins', async () => {
    await expect(raceTimeout(1000, Promise.resolve('done'))).resolves.toBe('done');
    expect(jest.getTimerCount()).toBe(0);
  });

  test('rethrows non-timeout errors', async () => {
    const error = new Error('network failure');

    await expect(raceTimeout(1000, Promise.reject(error))).rejects.toBe(error);
    expect(jest.getTimerCount()).toBe(0);
  });
});
