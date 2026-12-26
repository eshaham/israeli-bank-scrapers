import { TransactionTypes } from '../transactions';
import { convertParsedDataToTransactions } from './visa-cal';

describe('Visa Cal convertParsedDataToTransactions', () => {
  test('tolerates pending data without cardsList', () => {
    const result = convertParsedDataToTransactions([], { result: {} } as any);

    expect(result).toEqual([]);
  });

  test('tolerates completed months without bankAccounts/debit arrays', () => {
    const result = convertParsedDataToTransactions(
      [
        { result: {} } as any,
        { result: { bankAccounts: [{}] } } as any,
        { result: { bankAccounts: [{ debitDates: [], immidiateDebits: {} }] } } as any,
      ],
      null,
    );

    expect(result).toEqual([]);
  });

  test('tolerates debit-date entries without a transactions array', () => {
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              {
                debitDates: [{}],
                immidiateDebits: { debitDays: [{ transactions: undefined }] },
              },
            ],
          },
        } as any,
      ],
      null,
    );

    expect(result).toEqual([]);
  });

  test('treats a transaction with null debCrdDate as pending instead of an epoch date', () => {
    const result = convertParsedDataToTransactions([], {
      result: {
        cardsList: [
          {
            authDetalisList: [
              {
                trnTypeCode: '5',
                trnPurchaseDate: '2026-01-01T10:00:00Z',
                trnAmt: 50,
                trnCurrencySymbol: 'ILS',
                merchantName: 'Shop',
                branchCodeDesc: 'Food',
                transTypeCommentDetails: [],
                debCrdDate: null,
              },
            ],
          },
        ],
      },
    } as any);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      status: 'pending',
      date: '2026-01-01T10:00:00.000Z',
      processedDate: '2026-01-01T10:00:00.000Z',
      chargedAmount: -50,
      originalAmount: -50,
      description: 'Shop',
    });
    expect(result[0].processedDate).not.toBe(new Date(null as any).toISOString());
  });

  test('tolerates null entries in partial responses', () => {
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              null,
              {
                debitDates: [null],
                immidiateDebits: { debitDays: [null] },
              },
            ],
          },
        } as any,
      ],
      { result: { cardsList: [null, { authDetalisList: [null] }] } } as any,
    );

    expect(result).toEqual([]);
  });

  test('drops transactions with a missing purchase date instead of dating them now', () => {
    const result = convertParsedDataToTransactions([], {
      result: {
        cardsList: [
          {
            authDetalisList: [
              {
                trnPurchaseDate: undefined,
                trnAmt: 10,
                trnTypeCode: '5',
              },
            ],
          },
        ],
      },
    } as any);

    expect(result).toEqual([]);
  });

  test('classifies the observed string debit code 41 as a normal transaction', () => {
    const row = {
      trnTypeCode: '41',
      trnPurchaseDate: '2026-01-01T00:00:00Z',
      trnAmt: 12.5,
      amtBeforeConvAndIndex: 12.5,
      trnCurrencySymbol: 'ILS',
      debCrdCurrencySymbol: 'ILS',
      debCrdDate: '2026-01-05T00:00:00Z',
      merchantName: 'Shop',
      branchCodeDesc: 'Food',
      trnIntId: 'id-41',
      transTypeCommentDetails: [],
    };
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              {
                debitDates: [{ transactions: [row] }],
                immidiateDebits: { debitDays: [] },
              },
            ],
          },
        } as any,
      ],
      null,
    );

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe(TransactionTypes.Normal);
  });

  test('keeps numeric code 41 and genuine installment codes classified as installments', () => {
    const base = {
      trnPurchaseDate: '2026-01-01T00:00:00Z',
      trnAmt: 100,
      amtBeforeConvAndIndex: 100,
      trnCurrencySymbol: 'ILS',
      debCrdCurrencySymbol: 'ILS',
      debCrdDate: '2026-01-05T00:00:00Z',
      merchantName: 'Shop',
      branchCodeDesc: 'Food',
      trnIntId: 'id-1',
      transTypeCommentDetails: [],
    };
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              {
                debitDates: [
                  {
                    transactions: [
                      { ...base, trnTypeCode: 41 },
                      { ...base, trnTypeCode: '8' },
                    ],
                  },
                ],
                immidiateDebits: { debitDays: [] },
              },
            ],
          },
        } as any,
      ],
      null,
    );

    expect(result.map(transaction => transaction.type)).toEqual([
      TransactionTypes.Installments,
      TransactionTypes.Installments,
    ]);
  });

  test('maps a completed transaction without transTypeCommentDetails', () => {
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              {
                debitDates: [
                  {
                    transactions: [
                      {
                        trnTypeCode: '5',
                        trnPurchaseDate: '2026-01-01T00:00:00Z',
                        trnAmt: 100,
                        amtBeforeConvAndIndex: 100,
                        trnCurrencySymbol: 'ILS',
                        debCrdCurrencySymbol: 'ILS',
                        debCrdDate: '2026-01-05T00:00:00Z',
                        merchantName: 'Shop',
                        branchCodeDesc: 'Food',
                        trnIntId: 'id-1',
                      },
                    ],
                  },
                ],
                immidiateDebits: { debitDays: [] },
              },
            ],
          },
        } as any,
      ],
      null,
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      identifier: 'id-1',
      status: 'completed',
      chargedAmount: -100,
      originalAmount: -100,
      description: 'Shop',
      memo: '',
    });
  });
});
