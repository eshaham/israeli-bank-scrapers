import { getTransactionsFrame } from './base-beinleumi-group';

const IFRAME_NAME = 'iframe-old-pages';

function frameWithName(name: string) {
  return { name: () => name };
}

describe('getTransactionsFrame', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test('returns an already-present iframe immediately without waiting', async () => {
    jest.useFakeTimers();
    const frame = frameWithName(IFRAME_NAME);
    const page = { frames: jest.fn().mockReturnValue([frame]) };

    await expect(getTransactionsFrame(page as any)).resolves.toBe(frame);
    expect(page.frames).toHaveBeenCalledTimes(1);
  });

  test('retries after a delay when the iframe appears later', async () => {
    jest.useFakeTimers();
    const frame = frameWithName(IFRAME_NAME);
    const page = {
      frames: jest.fn().mockReturnValueOnce([]).mockReturnValue([frame]),
    };

    const promise = getTransactionsFrame(page as any);
    const assertion = expect(promise).resolves.toBe(frame);

    await jest.advanceTimersByTimeAsync(2000);
    await assertion;
    expect(page.frames).toHaveBeenCalledTimes(2);
  });

  test('returns null after three checks when the iframe is absent', async () => {
    jest.useFakeTimers();
    const page = { frames: jest.fn().mockReturnValue([]) };

    const promise = getTransactionsFrame(page as any);
    const assertion = expect(promise).resolves.toBeNull();

    await jest.advanceTimersByTimeAsync(4000);
    await assertion;
    expect(page.frames).toHaveBeenCalledTimes(3);
  });
});
