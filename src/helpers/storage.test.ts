import { getFromSessionStorage } from './storage';

describe('getFromSessionStorage', () => {
  test('parses a stored JSON value', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue('{"token":"abc"}') };

    await expect(getFromSessionStorage<{ token: string }>(page as any, 'key')).resolves.toEqual({ token: 'abc' });
    expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), 'key');
  });

  test('returns null when the key is missing', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(null) };

    await expect(getFromSessionStorage(page as any, 'missing')).resolves.toBeNull();
  });

  test('returns null instead of throwing when the stored value is not valid JSON', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue('not-json') };

    await expect(getFromSessionStorage(page as any, 'key')).resolves.toBeNull();
  });
});
