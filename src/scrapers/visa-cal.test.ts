import { SCRAPERS } from '../definitions';
import { exportTransactions, extendAsyncTimeout, getTestsConfig, maybeTestCompanyAPI } from '../tests/tests-utils';
import { LoginResults } from './base-scraper-with-browser';
import VisaCalScraper, { isCalApiAuthorizationRequest, isInitResponse } from './visa-cal';

const COMPANY_ID = 'visaCal'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('VisaCal legacy scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should take the token only from api.cal-online.co.il requests with a CALAuthScheme header', () => {
    const init = 'https://api.cal-online.co.il/Authentication/api/account/init';
    expect(isCalApiAuthorizationRequest(init, 'CALAuthScheme abc.def')).toBe(true);
    expect(isCalApiAuthorizationRequest(init, '')).toBe(false);
    expect(isCalApiAuthorizationRequest(init, undefined)).toBe(false);
    expect(isCalApiAuthorizationRequest(init, 'Bearer abc')).toBe(false);
    expect(isCalApiAuthorizationRequest('https://css.cal-online.co.il/cdn/cd/gwf', 'CALAuthScheme abc')).toBe(false);
  });

  test('should recognize an account/init response that holds the cards', () => {
    expect(isInitResponse({ result: { cards: [{ cardUniqueId: 'a', last4Digits: '1234' }] } })).toBe(true);
    expect(isInitResponse({ result: {} })).toBe(false);
    expect(isInitResponse(undefined)).toBe(false);
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.visaCal).toBeDefined();
    expect(SCRAPERS.visaCal.loginFields).toContain('username');
    expect(SCRAPERS.visaCal.loginFields).toContain('password');
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new VisaCalScraper(options);

      const result = await scraper.scrape({ username: '971sddksmsl', password: '3f3ssdkSD3d' });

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

    const scraper = new VisaCalScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.visaCal);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();
    // uncomment to test multiple accounts
    // expect(result?.accounts?.length).toEqual(2)
    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});
