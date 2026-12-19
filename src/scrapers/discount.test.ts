import DiscountScraper, { navigateOrErrorLabel } from './discount';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { SCRAPERS } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';

const COMPANY_ID = 'discount'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('Discount legacy scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  it('should resolve when the post-login navigation completes', async () => {
    const page = {
      waitForNavigation: jest.fn().mockResolvedValue(null),
      waitForSelector: jest.fn().mockReturnValue(new Promise(() => {})),
    };

    await expect(navigateOrErrorLabel(page as any)).resolves.toBeUndefined();
    expect(page.waitForSelector).toHaveBeenCalledWith('#general-error', { visible: true, timeout: undefined });
  });

  it('should resolve as soon as a visible login error label appears', async () => {
    const page = {
      waitForNavigation: jest.fn().mockReturnValue(new Promise(() => {})),
      waitForSelector: jest.fn().mockResolvedValue({}),
    };

    await expect(navigateOrErrorLabel(page as any)).resolves.toBeUndefined();
    expect(page.waitForSelector).toHaveBeenCalledWith('#general-error', { visible: true, timeout: undefined });
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.discount).toBeDefined();
    expect(SCRAPERS.discount.loginFields).toContain('id');
    expect(SCRAPERS.discount.loginFields).toContain('password');
    expect(SCRAPERS.discount.loginFields).toContain('num');
  });

  test('should recognize staying on the login page as invalid password', () => {
    const scraper = new DiscountScraper({ ...testsConfig.options, companyId: COMPANY_ID });

    const results = scraper.getLoginOptions({ id: '1', password: 'password', num: '2' }).possibleResults;

    expect(results[LoginResults.InvalidPassword]).toContain('https://start.telebank.co.il/login/#/LOGIN_PAGE');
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
