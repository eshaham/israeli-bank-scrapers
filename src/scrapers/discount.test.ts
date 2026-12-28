import DiscountScraper from './discount';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { SCRAPERS } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';
import * as fetchHelpers from '../helpers/fetch';

const COMPANY_ID = 'discount'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('Discount legacy scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.discount).toBeDefined();
    expect(SCRAPERS.discount.loginFields).toContain('id');
    expect(SCRAPERS.discount.loginFields).toContain('password');
    expect(SCRAPERS.discount.loginFields).toContain('num');
  });

  test('should request transactions from the ByDate endpoint with both dates and all flags', async () => {
    jest.useFakeTimers({ now: new Date(2026, 9, 12, 12) });
    const fetchSpy = jest
      .spyOn(fetchHelpers, 'fetchGetWithinPage')
      .mockResolvedValueOnce({
        UserAccountsData: { UserAccounts: [{ NewAccountInfo: { AccountID: '0123456789' } }] },
      })
      .mockResolvedValueOnce({
        CurrentAccountLastTransactions: { OperationEntry: [], CurrentAccountInfo: { AccountBalance: 0 } },
      });

    try {
      const scraper = new DiscountScraper({
        ...testsConfig.options,
        companyId: COMPANY_ID,
        startDate: new Date(2026, 8, 1, 12),
      });
      const result = await scraper.fetchData();

      expect(result.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      const url = new URL(fetchSpy.mock.calls[1][1]);
      expect(url.pathname).toBe('/Titan/gatewayAPI/lastTransactions/transactions/0123456789/ByDate');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        FromDate: '20260901',
        ToDate: '20261012',
        IsTransactionDetails: 'True',
        IsFutureTransactionFlag: 'True',
        IsEventNames: 'True',
        IsCategoryDescCode: 'True',
      });
    } finally {
      fetchSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new DiscountScraper(options);

      const result = await scraper.scrape({ id: 'e10s12', password: '3f3ss3d', num: '1234' });

      expect(result).toBeDefined();
      expect(result.success).toBeFalsy();
      expect(result.errorType).toBe(LoginResults.InvalidPassword);
    },
  );

  maybeTestCompanyAPI(COMPANY_ID)('should scrape transactions"', async () => {
    const options = {
      ...testsConfig.options,
      companyId: COMPANY_ID,
    };

    const scraper = new DiscountScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.discount);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();

    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});
