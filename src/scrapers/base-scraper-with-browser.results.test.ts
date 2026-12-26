import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { BaseScraperWithBrowser, getKeyByValue, LoginResults } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';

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

  test('passes the page and value to predicate conditions', async () => {
    const page = {} as any;
    const predicate = jest.fn().mockResolvedValue(true);
    const result = await getKeyByValue(
      {
        [LoginResults.Success]: [predicate],
      },
      'https://example.test/success',
      page,
    );

    expect(result).toBe(LoginResults.Success);
    expect(predicate).toHaveBeenCalledWith({ page, value: 'https://example.test/success' });
  });

  test('maps an AccountBlocked login result to a blocked-account error result', () => {
    const scraper = new BaseScraperWithBrowser({
      companyId: CompanyTypes.leumi,
      startDate: new Date('2026-01-01'),
    });
    const progress: ScraperProgressTypes[] = [];
    scraper.onProgress((_companyId, payload) => progress.push(payload.type));

    const result = (scraper as any).handleLoginResult(LoginResults.AccountBlocked);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.AccountBlocked,
      errorMessage: 'Account is blocked',
    });
    expect(progress).toEqual([ScraperProgressTypes.LoginFailed]);
  });
});
