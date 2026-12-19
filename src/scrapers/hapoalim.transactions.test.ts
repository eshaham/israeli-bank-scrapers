import { getAccountTransactions } from './hapoalim';

describe('Hapoalim getAccountTransactions', () => {
  test('handles an empty API response when additional transaction information is enabled', async () => {
    const page = {
      cookies: jest.fn().mockResolvedValue([]),
      evaluate: jest.fn().mockResolvedValue([JSON.stringify({}), 200]),
    };

    await expect(
      getAccountTransactions(
        'https://base.example',
        'https://api.example',
        page as any,
        '123',
        '20260101',
        '20260131',
        true,
      ),
    ).resolves.toEqual([]);
  });
});
