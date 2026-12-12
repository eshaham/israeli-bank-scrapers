import DiscountScraper, { convertTransactions } from './discount';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { CompanyTypes, SCRAPERS } from '../definitions';
import { type ScraperOptions } from './interface';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { LoginResults } from './base-scraper-with-browser';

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

describe('convertTransactions', () => {
  type DiscountTransaction = Parameters<typeof convertTransactions>[0][number];

  function createTransaction(overrides: Partial<DiscountTransaction> = {}): DiscountTransaction {
    return {
      OperationNumber: 111,
      OperationDate: '20260115',
      ValueDate: '20260116',
      OperationAmount: -250.75,
      OperationDescriptionToDisplay: 'רכישה',
      ...overrides,
    };
  }

  const optionsWithRawTransaction: ScraperOptions = {
    companyId: CompanyTypes.discount,
    startDate: new Date('2026-01-01'),
    includeRawTransaction: true,
  };

  test('maps amount, dates and description', () => {
    const [transaction] = convertTransactions([createTransaction()], TransactionStatuses.Completed);

    expect(transaction).toEqual({
      type: TransactionTypes.Normal,
      identifier: 111,
      date: '2026-01-14T22:00:00.000Z',
      processedDate: '2026-01-15T22:00:00.000Z',
      originalAmount: -250.75,
      originalCurrency: 'ILS',
      chargedAmount: -250.75,
      description: 'רכישה',
      status: TransactionStatuses.Completed,
    });
    expect(transaction.rawTransaction).toBeUndefined();
  });

  test('uses the provided transaction status', () => {
    const completed = convertTransactions([createTransaction()], TransactionStatuses.Completed);
    const pending = convertTransactions([createTransaction()], TransactionStatuses.Pending);

    expect(completed[0].status).toBe(TransactionStatuses.Completed);
    expect(pending[0].status).toBe(TransactionStatuses.Pending);
  });

  test('includes a cleaned raw transaction only when requested', () => {
    const [withoutRaw] = convertTransactions([createTransaction()], TransactionStatuses.Completed);
    expect(withoutRaw.rawTransaction).toBeUndefined();

    const [withRaw] = convertTransactions(
      [createTransaction()],
      TransactionStatuses.Completed,
      optionsWithRawTransaction,
    );
    expect(withRaw.rawTransaction).toEqual({
      OperationNumber: 111,
      OperationDate: '20260115',
      ValueDate: '20260116',
      OperationAmount: -250.75,
      OperationDescriptionToDisplay: 'רכישה',
    });
  });
});
