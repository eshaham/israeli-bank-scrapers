import HapoalimScraper, { convertTransactions } from './hapoalim';
import { maybeTestCompanyAPI, extendAsyncTimeout, getTestsConfig, exportTransactions } from '../tests/tests-utils';
import { CompanyTypes, SCRAPERS } from '../definitions';
import { type ScraperOptions } from './interface';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { LoginResults } from './base-scraper-with-browser';

const COMPANY_ID = 'hapoalim'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('Hapoalim legacy scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.hapoalim).toBeDefined();
    expect(SCRAPERS.hapoalim.loginFields).toContain('userCode');
    expect(SCRAPERS.hapoalim.loginFields).toContain('password');
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new HapoalimScraper(options);

      const result = await scraper.scrape({ userCode: 'e10s12', password: '3f3ss3d' });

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

    const scraper = new HapoalimScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.hapoalim);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();

    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});

describe('convertTransactions', () => {
  type HapoalimTransaction = Parameters<typeof convertTransactions>[0][number];

  function createTransaction(overrides: Partial<HapoalimTransaction> = {}): HapoalimTransaction {
    return {
      eventAmount: 100,
      eventActivityTypeCode: 1,
      currentBalance: 5000,
      pfmDetails: '',
      serialNumber: 1,
      eventDate: '20260115',
      valueDate: '20260116',
      ...overrides,
    };
  }

  const optionsWithRawTransaction: ScraperOptions = {
    companyId: CompanyTypes.hapoalim,
    startDate: new Date('2026-01-01'),
    includeRawTransaction: true,
  };

  test('maps a completed incoming transaction', () => {
    const [transaction] = convertTransactions([
      createTransaction({
        referenceNumber: 987654,
        activityDescription: 'העברה נכנסת',
        eventAmount: 1250.5,
      }),
    ]);

    expect(transaction).toEqual({
      type: TransactionTypes.Normal,
      identifier: 987654,
      date: '2026-01-14T22:00:00.000Z',
      processedDate: '2026-01-15T22:00:00.000Z',
      originalAmount: 1250.5,
      originalCurrency: 'ILS',
      chargedAmount: 1250.5,
      description: 'העברה נכנסת',
      status: TransactionStatuses.Completed,
      memo: '',
    });
    expect(transaction.rawTransaction).toBeUndefined();
  });

  test('negates the amount of an outbound transaction', () => {
    const [incoming, outbound] = convertTransactions([
      createTransaction({ eventAmount: 100.5 }),
      createTransaction({ eventActivityTypeCode: 2, eventAmount: 40.25 }),
    ]);

    expect(incoming.originalAmount).toBe(100.5);
    expect(incoming.chargedAmount).toBe(100.5);
    expect(outbound.originalAmount).toBe(-40.25);
    expect(outbound.chargedAmount).toBe(-40.25);
  });

  test('maps serial number zero to pending and non-zero to completed', () => {
    const [pending, completed] = convertTransactions([
      createTransaction({ serialNumber: 0 }),
      createTransaction({ serialNumber: 7 }),
    ]);

    expect(pending.status).toBe(TransactionStatuses.Pending);
    expect(completed.status).toBe(TransactionStatuses.Completed);
  });

  test('composes a memo from beneficiary details', () => {
    const [transaction] = convertTransactions([
      createTransaction({
        beneficiaryDetailsData: {
          partyHeadline: 'כותרת צד',
          partyName: 'שם צד',
          messageHeadline: 'כותרת הודעה',
          messageDetail: 'פירוט הודעה',
        },
      }),
    ]);

    expect(transaction.memo).toBe('כותרת צד שם צד. כותרת הודעה פירוט הודעה.');
  });

  test('includes a cleaned raw transaction only when requested', () => {
    const transaction = createTransaction({
      serialNumber: 4,
      eventAmount: 10,
      currentBalance: 490,
      pfmDetails: '',
      additionalInformation: [],
    });

    const [withoutRaw] = convertTransactions([transaction]);
    expect(withoutRaw.rawTransaction).toBeUndefined();

    const [withRaw] = convertTransactions([transaction], optionsWithRawTransaction);
    expect(withRaw.rawTransaction).toEqual({
      serialNumber: 4,
      eventDate: '20260115',
      valueDate: '20260116',
      eventAmount: 10,
      eventActivityTypeCode: 1,
      currentBalance: 490,
    });
  });
});
