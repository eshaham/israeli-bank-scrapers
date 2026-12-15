import { CompanyTypes, SCRAPERS } from '../definitions';
import { exportTransactions, extendAsyncTimeout, getTestsConfig, maybeTestCompanyAPI } from '../tests/tests-utils';
import { LoginResults } from './base-scraper-with-browser';
import HvrScraper from './hvr';

const testsConfig = getTestsConfig();

describe('HVR scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout();
  });

  it('should expose Hever login fields in scrapers constant', () => {
    expect(SCRAPERS[CompanyTypes.hvr]).toBeDefined();
    expect(SCRAPERS[CompanyTypes.hvr].name).toBe('Hever');
    expect(SCRAPERS[CompanyTypes.hvr].loginFields).toContain('id');
    expect(SCRAPERS[CompanyTypes.hvr].loginFields).toContain('password');
  });

  it('should use the monitored HVR login entrypoint and browser user agent', () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    const loginOptions = scraper.getLoginOptions({ id: 'test-id', password: 'test-password' });

    expect(loginOptions.loginUrl).toBe('https://www.hvr.co.il/orders/signin.aspx?redirect=/site/pg/gift_card_company');
    expect((loginOptions as any).userAgent).toMatch(/^Mozilla\/5\.0/);
  });

  it('should use the food variant of the gift card page for Teamim', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    const fetchCardTransactions = jest.spyOn(scraper as any, 'fetchCardTransactions').mockResolvedValue([]);
    jest.spyOn(scraper as any, 'fetchOrderList').mockResolvedValue([]);

    await scraper.fetchData();

    expect(fetchCardTransactions).toHaveBeenNthCalledWith(1, 'https://www.hvr.co.il/orders/gift_2000.aspx');
    expect(fetchCardTransactions).toHaveBeenNthCalledWith(2, 'https://www.hvr.co.il/orders/gift_2000.aspx?food=1');
  });

  it('should detect an invalid-password page without a live account', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    const conditions = scraper.getLoginOptions({ id: 'test-id', password: 'test-password' }).possibleResults[
      LoginResults.InvalidPassword
    ];
    const detector = conditions?.find(condition => typeof condition === 'function');
    const page = { $: jest.fn().mockResolvedValue({}) };

    expect(typeof detector).toBe('function');
    await expect((detector as (options: any) => Promise<boolean>)({ page })).resolves.toBe(true);
    expect(page.$).toHaveBeenCalledWith('#msg3');
  });

  it('should parse card rows from a deterministic fixture without a live account', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    const historyButton = { click: jest.fn().mockResolvedValue(undefined) };
    const row = (columns: string[]) => ({
      querySelectorAll: () => columns.map(innerText => ({ innerText })),
    });
    const page = {
      url: () => 'https://www.hvr.co.il/orders/gift_2000.aspx',
      $: jest.fn().mockImplementation((selector: string) => {
        if (selector === '#tz, #password') return null;
        if (selector === 'button[data-target="#collapseTwo"]') return historyButton;
        return null;
      }),
      waitForSelector: jest.fn().mockResolvedValue(undefined),
      waitForFunction: jest.fn().mockResolvedValue(undefined),
      $$eval: jest
        .fn()
        .mockImplementation((_selector: string, callback: (rows: any[]) => unknown) =>
          callback([
            row(['15/12/2026', 'unused', 'Gift card', '₪ 1,234.50']),
            row(['16/12/2026', 'unused', 'Coffee', '42.00']),
          ]),
        ),
    };
    (scraper as any).page = page;
    jest.spyOn(scraper as any, 'navigateTo').mockResolvedValue(undefined);

    const transactions = await (scraper as any).fetchCardTransactions('https://example.test/card');

    expect(transactions).toEqual([
      expect.objectContaining({
        description: 'Gift card',
        chargedAmount: 1234.5,
        originalCurrency: 'ILS',
      }),
      expect.objectContaining({ description: 'Coffee', chargedAmount: 42 }),
    ]);
    expect(historyButton.click).toHaveBeenCalledTimes(1);
  });

  it('should fail when a card page redirects to the sign-in form', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    (scraper as any).page = {
      url: () => 'https://www.hvr.co.il/signin.aspx?bs=1',
      $: jest.fn(),
    };

    await expect((scraper as any).assertAuthenticated()).rejects.toThrow(
      'HVR session expired or was redirected to sign-in',
    );
  });

  it('should fail rather than return a partial success after a card navigation failure', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });
    jest.spyOn(scraper as any, 'fetchCardTransactions').mockRejectedValue(new Error('redirected to sign-in'));
    jest.spyOn(scraper as any, 'fetchOrderList').mockResolvedValue([]);

    await expect(scraper.fetchData()).rejects.toThrow('redirected to sign-in');
  });

  maybeTestCompanyAPI(CompanyTypes.hvr, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password',
    async () => {
      const scraper = new HvrScraper({
        ...testsConfig.options,
        companyId: CompanyTypes.hvr,
      });

      const result = await scraper.scrape({ id: 'foofoofoo', password: 'barbarbar' });

      expect(result).toBeDefined();
      expect(result.success).toBeFalsy();
      expect(result.errorType).toBe(LoginResults.InvalidPassword);
    },
  );

  maybeTestCompanyAPI(CompanyTypes.hvr)('should scrape transactions', async () => {
    const scraper = new HvrScraper({
      ...testsConfig.options,
      companyId: CompanyTypes.hvr,
    });

    const result = await scraper.scrape(testsConfig.credentials[CompanyTypes.hvr]);
    expect(result).toBeDefined();
    expect(result.errorMessage).toBeFalsy();
    expect(result.errorType).toBeFalsy();
    expect(result.success).toBeTruthy();
    expect(result.accounts).toBeDefined();
    expect(result.accounts).toHaveLength(1);
    exportTransactions(CompanyTypes.hvr, result.accounts || []);
  });
});
