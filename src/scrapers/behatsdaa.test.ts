import { CompanyTypes, SCRAPERS } from '../definitions';
import { exportTransactions, extendAsyncTimeout, getTestsConfig, maybeTestCompanyAPI } from '../tests/tests-utils';
import { LoginResults } from './base-scraper-with-browser';
import BehatsdaaScraper from './behatsdaa';
import { ScraperErrorTypes } from './errors';

const testsConfig = getTestsConfig();

describe('Behatsdaa scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout();
  });

  it('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS[CompanyTypes.behatsdaa]).toBeDefined();
    expect(SCRAPERS[CompanyTypes.behatsdaa].loginFields).toContain('id');
    expect(SCRAPERS[CompanyTypes.behatsdaa].loginFields).toContain('password');
  });

  it('should fail fast when the login submit button is missing', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = { $: jest.fn().mockResolvedValue(null) };
    const submit = scraper.getLoginOptions({ id: 'test-id', password: 'test-password' }).submitButtonSelector;

    expect(typeof submit).toBe('function');
    await expect((submit as () => Promise<void>)()).rejects.toThrow('Login submit button not found');
  });

  it('should detect the login error label as an invalid password', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    const conditions = scraper.getLoginOptions({ id: 'test-id', password: 'test-password' }).possibleResults[
      LoginResults.InvalidPassword
    ];
    const detector = conditions?.find(condition => typeof condition === 'function');

    expect(typeof detector).toBe('function');
    const page = { $: jest.fn().mockResolvedValueOnce({}).mockResolvedValueOnce(null) };
    await expect((detector as (options: any) => Promise<boolean>)({ page })).resolves.toBe(true);
    await expect((detector as (options: any) => Promise<boolean>)({ page })).resolves.toBe(false);
    expect(page.$).toHaveBeenCalledWith('.custom-input-error-label');
  });

  it.each([
    ['top-level', { errorDescription: 'Session expired' }],
    ['nested', { data: { errorDescription: 'Session expired' } }],
  ])('should preserve a %s purchase-history error message', async (_location, response) => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = {
      evaluate: jest
        .fn()
        .mockResolvedValueOnce('token')
        .mockResolvedValueOnce([JSON.stringify(response), 200]),
    };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'Session expired',
    });
  });

  it('should return an error type when the user token is missing', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = { evaluate: jest.fn().mockResolvedValue(null) };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'TokenNotFound',
    });
  });

  it('should return an error type when the purchase history has no data', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = {
      evaluate: jest
        .fn()
        .mockResolvedValueOnce('token')
        .mockResolvedValueOnce([JSON.stringify({}), 200]),
    };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'NoData',
    });
  });

  it('should default a missing memberId to an empty account number', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = {
      evaluate: jest
        .fn()
        .mockResolvedValueOnce('token')
        .mockResolvedValueOnce([JSON.stringify({ data: { variants: [] } }), 200]),
    };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: '', txns: [] }],
    });
  });

  it('should skip malformed variant entries without an order date', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = {
      evaluate: jest
        .fn()
        .mockResolvedValueOnce('token')
        .mockResolvedValueOnce([
          JSON.stringify({ data: { memberId: 'member-1', variants: [null, { orderDate: undefined }] } }),
          200,
        ]),
    };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: 'member-1', txns: [] }],
    });
  });

  it('should treat a purchase history without variants as an empty transaction list', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });
    (scraper as any).page = {
      evaluate: jest
        .fn()
        .mockResolvedValueOnce('token')
        .mockResolvedValueOnce([JSON.stringify({ data: { memberId: 'member-1' } }), 200]),
    };

    await expect(scraper.fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: 'member-1', txns: [] }],
    });
  });

  maybeTestCompanyAPI(CompanyTypes.behatsdaa, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const scraper = new BehatsdaaScraper({
        ...testsConfig.options,
        companyId: CompanyTypes.behatsdaa,
      });

      const result = await scraper.scrape({ id: 'foofoofoo', password: 'barbarbar' });

      expect(result).toBeDefined();
      expect(result.success).toBeFalsy();
      expect(result.errorType).toBe(LoginResults.InvalidPassword);
    },
  );

  maybeTestCompanyAPI(CompanyTypes.behatsdaa)('should scrape transactions', async () => {
    const scraper = new BehatsdaaScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.behatsdaa,
    });

    const result = await scraper.scrape(testsConfig.credentials[CompanyTypes.behatsdaa]);
    expect(result).toBeDefined();
    expect(result.errorMessage).toBeFalsy();
    expect(result.errorType).toBeFalsy();
    expect(result.success).toBeTruthy();
    expect(result.accounts).toBeDefined();
    expect(result.accounts).toHaveLength(1);
    exportTransactions(CompanyTypes.behatsdaa, result.accounts || []);
  });
});
