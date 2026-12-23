import MaxScraper, { getMemo, mapTransaction, type ScrapedTransaction } from './max';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { CompanyTypes, SCRAPERS } from '../definitions';
import { LoginResults } from './base-scraper-with-browser';
import { TransactionStatuses } from '../transactions';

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

describe('Max transaction identifiers', () => {
  const transaction: ScrapedTransaction = {
    shortCardNumber: '1234',
    purchaseDate: '2026-01-01',
    paymentDate: null,
    actualPaymentAmount: '20',
    paymentCurrency: 376,
    originalCurrency: 'ILS',
    originalAmount: 20,
    planName: 'רגילה',
    planTypeId: 5,
    comments: '',
    merchantName: 'Test merchant',
    categoryId: 1,
  };

  test.each(['uid', 'authorizationNumber'] as const)(
    'distinguishes otherwise identical pending transactions using %s',
    field => {
      const rawTransactions = ['123', '456'].map(identifier => ({
        ...transaction,
        ...(field === 'uid' ? { uid: identifier } : { dealData: { authorizationNumber: identifier } }),
      }));
      const mapped = rawTransactions.map(raw => mapTransaction(raw));

      expect(mapped.map(txn => txn.identifier)).toEqual(['123', '456']);
      expect(mapped.map(txn => txn.status)).toEqual([TransactionStatuses.Pending, TransactionStatuses.Pending]);
    },
  );

  test.each([
    { uid: '123', dealData: { authorizationNumber: '456' } },
    { uid: '000', dealData: { authorizationNumber: '123' } },
    { uid: 123, dealData: { authorizationNumber: 456 } },
    { uid: 0, dealData: { authorizationNumber: 123 } },
  ])('keeps the identifier when a pending transaction settles: %o', identity => {
    const pending = mapTransaction({ ...transaction, ...identity });
    const settled = mapTransaction({
      ...transaction,
      ...identity,
      uid: String(identity.uid),
      paymentDate: '2026-02-01',
      dealData: { authorizationNumber: String(identity.dealData.authorizationNumber), arn: 'settled-arn' },
    });

    expect(pending.identifier).toBe('123');
    expect(settled.identifier).toBe(pending.identifier);
    expect(settled.status).toBe(TransactionStatuses.Completed);
  });

  test.each<[Partial<ScrapedTransaction>, string | undefined]>([
    [{ uid: '123', dealData: { authorizationNumber: '456', arn: '789' } }, '123'],
    [{ uid: 123, dealData: { authorizationNumber: 456, arn: '789' } }, '123'],
    [{ uid: '', dealData: { authorizationNumber: '00456', arn: '789' } }, '00456'],
    [{ uid: 0, dealData: { authorizationNumber: 456, arn: '789' } }, '456'],
    [{ uid: '000', dealData: { authorizationNumber: '456', arn: '789' } }, '456'],
    [{ uid: ' 000 ', dealData: { authorizationNumber: ' 00456 ', arn: '789' } }, '00456'],
    [{ uid: null, dealData: { authorizationNumber: null, arn: '789' } }, '789'],
    [{ uid: ' ', dealData: { authorizationNumber: '', arn: '789' } }, '789'],
    [{ dealData: { authorizationNumber: '000', arn: '789' } }, '789'],
    [{ dealData: { authorizationNumber: 0, arn: '789' } }, '789'],
    [{ dealData: { arn: '789' } }, '789'],
    [{}, undefined],
    [{ dealData: { arn: '' } }, undefined],
    [{ dealData: { arn: 0 } }, undefined],
    [{ uid: '000', dealData: { authorizationNumber: '', arn: '000' } }, undefined],
  ])('uses the first non-placeholder identifier for %o', (identity, expected) => {
    expect(mapTransaction({ ...transaction, ...identity }).identifier).toBe(expected);
  });

  test.each<[Partial<ScrapedTransaction>, string]>([
    [{ uid: '123', dealData: { authorizationNumber: '456', arn: '789' } }, '123'],
    [{ dealData: { authorizationNumber: '456', arn: '789' } }, '456'],
    [{ dealData: { arn: '789' } }, '789'],
    [{}, 'undefined'],
  ])('preserves installment suffixes for %o', (identity, expected) => {
    const installments = [1, 2].map(number =>
      mapTransaction({
        ...transaction,
        ...identity,
        planName: 'תשלומים',
        comments: `תשלום ${number} מתוך 3`,
      }),
    );

    expect(installments.map(txn => txn.identifier)).toEqual([`${expected}_1`, `${expected}_2`]);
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
