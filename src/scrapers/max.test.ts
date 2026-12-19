import { runInNewContext } from 'node:vm';
import MaxScraper, { getMemo } from './max';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { CompanyTypes, SCRAPERS } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';

const COMPANY_ID = 'max'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('Max scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.max).toBeDefined();
    expect(SCRAPERS.max.loginFields).toContain('username');
    expect(SCRAPERS.max.loginFields).toContain('password');
  });

  test.each<[number, number, number, LoginResults, boolean]>([
    [0, 4, 11, LoginResults.InvalidPassword, true],
    [0, 4, 13, LoginResults.InvalidPassword, false],
    [0, 4, 17, LoginResults.InvalidPassword, false],
    [0, 4, 30, LoginResults.InvalidPassword, false],
    [0, 4, 9, LoginResults.InvalidPassword, false],
    [1, 4, 11, LoginResults.InvalidPassword, false],
    [0, 1, 0, LoginResults.ChangePassword, true],
    [0, 4, 0, LoginResults.ChangePassword, false],
  ])(
    'classifies login envelope %i, status %i, LoginCode %i as %s: %s',
    async (code, status, loginCode, result, expected) => {
      const scraper = new MaxScraper({ companyId: CompanyTypes.max, startDate: new Date('2026-01-01') });
      Object.defineProperty(scraper, 'page', {
        value: { evaluate: jest.fn().mockResolvedValue({ code, status, loginCode }) },
      });
      const options = scraper.getLoginOptions({ username: 'invented-user', password: 'invented-password' });
      if (typeof options.submitButtonSelector !== 'function') throw new Error('Expected API login action');
      await options.submitButtonSelector();
      const condition = options.possibleResults[result]?.[0];
      if (typeof condition !== 'function') throw new Error('Expected login-result condition');
      expect(await condition()).toBe(expected);
    },
  );

  describe('website login fallback', () => {
    const credentials = { username: 'invented-user', password: 'invented-password' };
    const website = 'https://www.max.co.il';
    const api = 'https://onlinelcapi.max.co.il';

    function setup(
      loginStatus: number,
      enabled = true,
      logoffStatus = 204,
      loginResult = 4,
      landing = '/homepage/personal',
    ) {
      const scraper = new MaxScraper({
        companyId: CompanyTypes.max,
        startDate: new Date('2026-01-01'),
        optInFeatures: enabled ? ['max:websiteLoginFallback'] : [],
      });
      const fetch = jest
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: logoffStatus }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ReturnCode: 0, Result: { LoginStatus: loginResult, LoginCode: 11 } }), {
            status: loginStatus,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      const page = {
        goto: jest.fn().mockResolvedValue(null),
        waitForSelector: jest.fn(),
        waitForFunction: jest.fn(),
        $: jest.fn().mockResolvedValue(null),
        $eval: jest.fn(),
        type: jest.fn(),
        url: jest.fn().mockReturnValue(`${website}/login`),
        evaluate: jest
          .fn()
          .mockResolvedValueOnce({ code: 0, authenticated: false })
          .mockImplementationOnce((fn, args) =>
            runInNewContext(`(${fn.toString()})(args)`, { args, fetch, crypto, document: { cookie: '' } }),
          )
          .mockResolvedValueOnce(`${website}${landing}`),
      };
      Object.defineProperty(scraper, 'page', { value: page });
      return { scraper, page };
    }

    test('submits the website form once after a login 400 and reads balances from the website', async () => {
      const { scraper, page } = setup(400);
      await expect(scraper.login(credentials)).resolves.toEqual({ success: true });
      expect(page.goto.mock.calls.map(([url]) => url)).toEqual([
        `${api}/api/registered/clientcontext`,
        `${website}/login`,
      ]);
      expect(page.type.mock.calls).toEqual([
        ['#user-name', credentials.username],
        ['#password', credentials.password],
      ]);
      page.evaluate.mockResolvedValue(['{}', 200]);
      await expect(scraper.fetchData()).resolves.toEqual({ success: true, accounts: [] });
      expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), `${website}/api/registered/getHomePageData`);
    });

    test('waits for visible website controls even when animation frames are suspended', async () => {
      const { scraper, page } = setup(400);
      await scraper.login(credentials);
      const [ready, options, selector] = page.waitForFunction.mock.calls[0];
      expect(options.polling).toBe(200);
      expect(selector).toBe('.personal-area > a.go-to-personal-area');
      const control = { getClientRects: jest.fn().mockReturnValue([]) };
      const document = { querySelector: () => control };
      const getComputedStyle = () => ({ visibility: 'visible' });
      const visible = () =>
        runInNewContext(`(${ready.toString()})(selector)`, { selector, document, getComputedStyle });
      expect(visible()).toBe(false);
      control.getClientRects.mockReturnValue([{}]);
      expect(visible()).toBe(true);
    });

    test('waits for a visible error dialog before classifying a website login failure', async () => {
      const { scraper, page } = setup(400, true, 204, 4, '/login');
      const location = { href: page.url() };
      const dialog = { getClientRects: jest.fn().mockReturnValue([]) };
      const document = { querySelector: () => dialog };
      page.waitForFunction.mockImplementation((fn, _options, urls, dialogs) => {
        if (!dialogs) return;
        const ready = () => runInNewContext(`(${fn.toString()})(urls, dialogs)`, { urls, dialogs, location, document });
        expect(ready()).toBe(false);
        dialog.getClientRects.mockReturnValue([{}]);
        expect(ready()).toBe(true);
      });
      page.evaluate.mockImplementationOnce((fn, selector) =>
        runInNewContext(`(${fn.toString()})(selector)`, { selector, document }),
      );
      await expect(scraper.login(credentials)).resolves.toMatchObject({ errorType: LoginResults.InvalidPassword });
      expect(page.waitForFunction).toHaveBeenCalledTimes(4);
    });

    test('keeps the API session when login succeeds', async () => {
      const { scraper, page } = setup(200, true, 204, 0);
      page.url.mockReturnValue(`${api}/api/registered/clientcontext`);
      await expect(scraper.login(credentials)).resolves.toEqual({ success: true });
      expect(page.goto).toHaveBeenCalledTimes(1);
      page.evaluate.mockResolvedValue(['{}', 200]);
      await scraper.fetchData();
      expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), `${api}/api/registered/getHomePageData`);
    });

    test('never fills credentials on a different origin', async () => {
      const { scraper, page } = setup(400);
      page.url.mockReturnValue('https://example.org/login');
      await expect(scraper.login(credentials)).rejects.toThrow('Unexpected Max login origin');
      expect(page.type).not.toHaveBeenCalled();
    });

    test.each([
      [400, false, 204, 400],
      [400, true, 400, 400],
      [429, true, 204, 429],
    ] as const)('does not retry login %i, enabled %s, logoff %i', async (login, enabled, logoff, status) => {
      const { scraper, page } = setup(login, enabled, logoff);
      await expect(scraper.login(credentials)).rejects.toThrow(`Max API login request failed (${status})`);
      expect(page.goto).toHaveBeenCalledTimes(1);
    });

    test('does not submit credentials again after an invalid password', async () => {
      const { scraper, page } = setup(200);
      await expect(scraper.login(credentials)).resolves.toMatchObject({ errorType: LoginResults.InvalidPassword });
      expect(page.goto).toHaveBeenCalledTimes(1);
    });
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new MaxScraper(options);

      const result = await scraper.scrape({ username: 'e10s12', password: '3f3ss3d' });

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

    const scraper = new MaxScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.max);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();

    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});

describe('getMemo', () => {
  type TransactionForMemoTest = Parameters<typeof getMemo>[0];
  test.each<[TransactionForMemoTest, string]>([
    [{ comments: '' }, ''],
    [{ comments: 'comment without funds' }, 'comment without funds'],
    [{ comments: '', fundsTransferReceiverOrTransfer: 'Daniel H' }, 'Daniel H'],
    [{ comments: '', fundsTransferReceiverOrTransfer: 'Daniel', fundsTransferComment: 'Foo bar' }, 'Daniel: Foo bar'],
    [
      { comments: '', promotionClub: 'הנחת מועדון: מועדון לדוגמה', promotionAmount: -12.34 },
      'הנחת מועדון: מועדון לדוגמה: -12.34',
    ],
    [
      {
        comments: 'comment',
        fundsTransferReceiverOrTransfer: 'Test recipient',
        fundsTransferComment: 'Foo bar',
        promotionClub: 'Club discount',
        promotionAmount: -12.34,
      },
      'comment Test recipient: Foo bar | Club discount: -12.34',
    ],
    [{ comments: 'comment', promotionClub: null, promotionAmount: null }, 'comment'],
    [{ comments: '', promotionClub: 'Club discount', promotionAmount: null }, 'Club discount'],
    [{ comments: '', promotionClub: null, promotionAmount: -12.34 }, '-12.34'],
    [{ comments: '', promotionClub: 'Club discount', promotionAmount: 0 }, 'Club discount: 0'],
  ])('%o should create memo: %s', (transaction, expected) => {
    const memo = getMemo(transaction);
    expect(memo).toBe(expected);
  });
});
