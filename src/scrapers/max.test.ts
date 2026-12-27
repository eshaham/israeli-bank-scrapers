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

  test.each([
    [20, 14],
    [14, 14],
    [8, 8],
  ])('sends a password of %i characters as %i, like the login form on the website', async (length, expected) => {
    const scraper = new MaxScraper({ companyId: CompanyTypes.max, startDate: new Date('2026-01-01') });
    const evaluate = jest.fn().mockResolvedValue({ code: 0, status: 0, loginCode: 0 });
    Object.defineProperty(scraper, 'page', { value: { evaluate } });
    const typed = 'abcdefghijklmnopqrst'.slice(0, length);
    const options = scraper.getLoginOptions({ username: 'user', password: typed });
    if (typeof options.submitButtonSelector !== 'function') throw new Error('Expected API login action');
    await options.submitButtonSelector();
    expect(evaluate.mock.calls[0][1].credentials).toEqual({ username: 'user', password: typed.slice(0, expected) });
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
