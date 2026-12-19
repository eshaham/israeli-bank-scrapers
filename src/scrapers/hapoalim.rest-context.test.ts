import { getRestContext } from './hapoalim';

describe('Hapoalim getRestContext', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    delete (global as any).window;
  });

  test('waits for restContext to be populated after bnhpApp appears', async () => {
    (global as any).window = { bnhpApp: {} };
    let evaluateCalls = 0;
    const page = {
      evaluate: jest.fn((fn: () => unknown) => {
        evaluateCalls += 1;
        return Promise.resolve(evaluateCalls === 1 ? false : fn());
      }),
    };

    const promise = getRestContext(page as any);
    const assertion = expect(promise).resolves.toBe('restContext');

    (global as any).window.bnhpApp.restContext = '/restContext';
    await jest.advanceTimersByTimeAsync(100);
    await assertion;

    expect(page.evaluate).toHaveBeenCalledTimes(3);
  });
});
