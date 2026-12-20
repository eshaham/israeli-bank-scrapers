import { getKeyByValue, LoginResults } from './base-scraper-with-browser';

describe('BaseScraperWithBrowser getKeyByValue', () => {
  test('skips possible-result keys with undefined condition arrays', async () => {
    const result = await getKeyByValue(
      {
        [LoginResults.Success]: undefined,
        [LoginResults.InvalidPassword]: ['https://example.test/invalid'],
      },
      'https://example.test/invalid',
      {} as any,
    );

    expect(result).toBe(LoginResults.InvalidPassword);
  });
});
