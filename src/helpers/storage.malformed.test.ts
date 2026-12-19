import { getFromSessionStorage } from './storage';

describe('getFromSessionStorage', () => {
  test('returns parsed JSON for a valid stored value', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue('{"token":"abc"}') };

    await expect(getFromSessionStorage(page as any, 'init')).resolves.toEqual({ token: 'abc' });
    expect(page.evaluate).toHaveBeenCalledTimes(1);
  });

  test('returns null when the key is missing', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(null) };

    await expect(getFromSessionStorage(page as any, 'missing')).resolves.toBeNull();
  });

  test('returns null instead of throwing when the stored value is not valid JSON', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue('not-json') };

    await expect(getFromSessionStorage(page as any, 'init')).resolves.toBeNull();
  });
});
