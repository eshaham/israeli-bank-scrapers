import YahavScraper, { parseBalanceText } from './yahav';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { SCRAPERS } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';

const COMPANY_ID = 'yahav'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('Yahav scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should parse balance amounts and reject non-amounts', () => {
    expect(parseBalanceText('1,234.56 ₪')).toBe(1234.56);
    expect(parseBalanceText('-1,234.56 ₪')).toBe(-1234.56);
    expect(parseBalanceText('1,234.56- ₪')).toBe(-1234.56);
    expect(parseBalanceText('(987.10)')).toBe(-987.1);
    expect(parseBalanceText('0.00 ₪')).toBe(0);
    expect(parseBalanceText('16/12/2026')).toBeUndefined();
    expect(parseBalanceText('')).toBeUndefined();
    expect(parseBalanceText(null)).toBeUndefined();
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.yahav).toBeDefined();
    expect(SCRAPERS.yahav.loginFields).toContain('username');
    expect(SCRAPERS.yahav.loginFields).toContain('password');
    expect(SCRAPERS.yahav.loginFields).toContain('nationalID');
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new YahavScraper(options);

      const result = await scraper.scrape({ username: 'e10s12', password: '3f3ss3d', nationalID: '12345679' });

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

    const scraper = new YahavScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.yahav);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();

    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});
