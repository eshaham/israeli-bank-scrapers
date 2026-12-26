import { ISO_DATE_REGEX } from '../constants';
import { ilMoment } from '../helpers/dates';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { convertTransactions as convertBeinleumiTransactions, getTransactionIdentifier } from './base-beinleumi-group';
import { convertTransactions as convertIsracardTransactions } from './base-isracard-amex';
import { convertTransactions as convertUnionTransactions } from './union-bank';
import { convertTransactions as convertDiscountTransactions } from './discount';
import { convertTransactions as convertHapoalimTransactions } from './hapoalim';
import { extractTransactionsFromPage, parseLeumiBalance } from './leumi/leumi';
import * as fetchHelpers from '../helpers/fetch';
import { getCardBalanceDate, mapTransaction, fetchTransactionsForMonth, scrapeMonths } from './max';
import { variantToTransaction } from './behatsdaa';
import { convertParsedDataToTransactions } from './visa-cal';
import { parseBalanceText } from './yahav';

function rawBeinleumiRow(overrides: Record<string, unknown> = {}) {
  return {
    date: '01/01/2026',
    reference: 'ref-123',
    description: 'Shop',
    memo: '',
    debit: '',
    credit: '₪1,234.56',
    status: TransactionStatuses.Completed,
    ...overrides,
  } as any;
}

describe('Beinleumi and Union convertTransactions', () => {
  test('drops null and invalid-date rows and parses formatted amounts', () => {
    const result = convertBeinleumiTransactions([
      null as any,
      rawBeinleumiRow({ date: '' }),
      rawBeinleumiRow({ date: 'not-a-date' }),
      rawBeinleumiRow(),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ originalAmount: 1234.56, date: expect.stringMatching(ISO_DATE_REGEX) });
  });

  test('supports opt-in composite identifiers', () => {
    const txn = rawBeinleumiRow();
    expect(getTransactionIdentifier(txn, false)).toBeNaN();
    const composite = getTransactionIdentifier(txn, true, '123');
    expect(composite).toBe('123_ref-123_01/01/2026_1234.56_Shop');
  });

  test('Union drops rows without valid dates', () => {
    const result = convertUnionTransactions([
      null as any,
      rawBeinleumiRow({ date: 'bad' }),
      { ...rawBeinleumiRow(), date: '01/01/2026' },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].date).toMatch(ISO_DATE_REGEX);
  });
});

describe('Isracard/Amex convertTransactions', () => {
  const base = {
    dealSumType: '0',
    voucherNumberRatz: '123456789',
    voucherNumberRatzOutbound: '987654321',
    dealSumOutbound: false,
    fullPurchaseDate: '01/01/2026',
    fullPurchaseDateOutbound: '02/01/2026',
    fullPaymentDate: '10/01/2026',
    dealSum: 100,
    paymentSum: 100,
    currencyId: '1',
    fullSupplierNameHeb: 'Shop',
    moreInfo: '',
    currentPaymentCurrency: '1',
  };

  test('drops null rows and invalid dates', () => {
    const result = convertIsracardTransactions(
      [null as any, { ...base, fullPurchaseDate: 'bad' } as any, base as any],
      '2026-01-11T00:00:00.000Z',
    );
    expect(result).toHaveLength(1);
    expect(result[0].date).toMatch(ISO_DATE_REGEX);
  });

  test('falls back between purchase dates and processed date', () => {
    const [txn] = convertIsracardTransactions(
      [{ ...base, fullPurchaseDate: '', fullPurchaseDateOutbound: '02/01/2026', dealSumOutbound: true } as any],
      '2026-01-11T00:00:00.000Z',
    );
    expect(txn.date).toMatch(ISO_DATE_REGEX);
    expect(txn.processedDate).toMatch(ISO_DATE_REGEX);
  });
});

describe('Discount and Hapoalim convertTransactions', () => {
  test('Discount falls back to operation date when value date missing or invalid', () => {
    const result = convertDiscountTransactions(
      [
        {
          OperationNumber: 1,
          OperationDate: '20260101',
          ValueDate: 'bad',
          OperationAmount: -10,
          OperationDescriptionToDisplay: 'x',
        } as any,
        {
          OperationNumber: 2,
          OperationDate: '',
          ValueDate: '20260101',
          OperationAmount: -10,
          OperationDescriptionToDisplay: 'x',
        } as any,
      ],
      TransactionStatuses.Completed,
    );

    expect(result).toHaveLength(1);
    expect(result[0].processedDate).toBe(result[0].date);
  });

  test('Hapoalim falls back between eventDate and valueDate', () => {
    const base = {
      eventAmount: -10,
      eventActivityTypeCode: 1,
      currentBalance: 0,
      pfmDetails: '',
      activityDescription: 'x',
      referenceNumber: 1,
    } as any;
    const result = convertHapoalimTransactions([
      { ...base, eventDate: undefined, valueDate: '20260102' },
      { ...base, eventDate: undefined, valueDate: undefined },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].date).toMatch(ISO_DATE_REGEX);
  });
});

describe('Leumi helpers', () => {
  test.each<[string | number | null | undefined, number | undefined]>([
    [undefined, undefined],
    [null, undefined],
    ['', undefined],
    ['1,234.56', 1234.56],
    ['₪3,000.25', 3000.25],
    [0, 0],
  ])('parseLeumiBalance(%j) => %s', (input, expected) => {
    expect(parseLeumiBalance(input)).toBe(expected);
  });

  test('extractTransactionsFromPage drops invalid dates and handles empty arrays', () => {
    expect(extractTransactionsFromPage(null as any, TransactionStatuses.Completed)).toEqual([]);
    const result = extractTransactionsFromPage(
      [
        null,
        { DateUTC: undefined, Amount: 1 },
        { DateUTC: 'bad', Amount: 2 },
        { DateUTC: '2026-01-01T00:00:00Z', Amount: 3, Description: 'ok' },
      ],
      TransactionStatuses.Completed,
    );
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('Max helpers', () => {
  const base = {
    shortCardNumber: '1234',
    purchaseDate: '2026-01-01T00:00:00.000Z',
    paymentDate: 'bad-date',
    actualPaymentAmount: '50',
    paymentCurrency: 376,
    originalCurrency: 'ILS',
    originalAmount: 50,
    planName: 'רגילה',
    planTypeId: 1,
    comments: '',
    merchantName: '  Shop  ',
    categoryId: 1,
  } as any;

  test('mapTransaction falls back to purchase date for invalid paymentDate', () => {
    const txn = mapTransaction(base);
    expect(txn.status).toBe(TransactionStatuses.Completed);
    expect(txn.processedDate).toBe(txn.date);
    expect(txn.description).toBe('Shop');
  });

  test('getCardBalanceDate handles null CycleSummary entries', () => {
    expect(getCardBalanceDate({ CycleSummary: [null] } as any)).toBeUndefined();
    expect(getCardBalanceDate({ CycleSummary: [{ CurrencySymbol: '₪', Date: '2026-01-01' }] } as any)).toBe(
      '2026-01-01',
    );
  });

  test('fetchTransactionsForMonth skips rows without any valid date', async () => {
    const row = {
      shortCardNumber: '1234',
      purchaseDate: '2026-01-01T00:00:00.000Z',
      paymentDate: null,
      actualPaymentAmount: '50',
      paymentCurrency: 376,
      originalCurrency: 'ILS',
      originalAmount: 50,
      planName: 'רגילה',
      planTypeId: 1,
      comments: '',
      merchantName: 'Shop',
      categoryId: 1,
    };
    const spy = jest.spyOn(fetchHelpers, 'fetchGetWithinPage').mockResolvedValue({
      result: {
        transactions: [
          row,
          { ...row, purchaseDate: 'not-a-date' },
          { ...row, purchaseDate: '', paymentDate: null },
          { ...row, planName: '' },
        ],
      },
    });
    try {
      const result = await fetchTransactionsForMonth({} as never, ilMoment('2026-01-01'));
      expect(result['1234']).toHaveLength(1);
      expect(result['1234'][0].date).toBe('2026-01-01T00:00:00.000Z');
      expect(result['1234'][0].processedDate).toBe('2026-01-01T00:00:00.000Z');
    } finally {
      spy.mockRestore();
    }
  });

  test('scrapeMonths isolates failed months and keeps successful results', async () => {
    const result = await scrapeMonths<string>(
      [ilMoment('2026-01-01'), ilMoment('2026-02-01'), ilMoment('2026-03-01')],
      month =>
        month.month() === 1 ? Promise.reject(new Error('month failed')) : Promise.resolve(month.format('YYYY-MM')),
    );
    expect(result.results).toEqual(['2026-01', '2026-03']);
    expect(result.errors).toHaveLength(1);
  });
});

describe('Behatsdaa variantToTransaction and Visa Cal convertParsedDataToTransactions', () => {
  test('variantToTransaction returns ISO timestamps', () => {
    const txn = variantToTransaction({
      name: 'Shop',
      variantName: 'var',
      customerPrice: 10,
      orderDate: '2026-01-01T10:00:00',
      tTransactionID: 'id',
    });
    expect(txn.date).toMatch(ISO_DATE_REGEX);
    expect(txn.originalAmount).toBe(-10);
    expect(txn.type).toBe(TransactionTypes.Normal);
  });

  test('Visa Cal tolerates partial responses and drops invalid purchase dates', () => {
    expect(convertParsedDataToTransactions([{ result: {} } as any], { result: {} } as any)).toEqual([]);
    expect(
      convertParsedDataToTransactions([], {
        result: {
          cardsList: [
            null,
            {
              authDetalisList: [
                null,
                { trnPurchaseDate: undefined, trnAmt: 10, trnTypeCode: '5' },
                {
                  trnTypeCode: '5',
                  trnPurchaseDate: '2026-01-01T10:00:00Z',
                  trnAmt: 50,
                  trnCurrencySymbol: 'ILS',
                  merchantName: 'Shop',
                  branchCodeDesc: 'Food',
                  debCrdDate: null,
                },
              ],
            },
          ],
        },
      } as any),
    ).toEqual([
      expect.objectContaining({
        status: TransactionStatuses.Pending,
        chargedAmount: -50,
        description: 'Shop',
        memo: '',
      }),
    ]);
  });
});

describe('Yahav parseBalanceText', () => {
  test.each<[string | null | undefined, number | undefined]>([
    [undefined, undefined],
    ['', undefined],
    ['1,234.56 ₪', 1234.56],
    ['-1,234.56 ₪', -1234.56],
    ['1,234.56- ₪', -1234.56],
    ['(1,234.56)', -1234.56],
    ['01/01/2026', undefined],
  ])('parses %j', (input, expected) => {
    expect(parseBalanceText(input)).toBe(expected);
  });
});
