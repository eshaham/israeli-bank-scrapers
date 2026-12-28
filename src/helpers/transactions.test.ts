import { ilMoment } from './dates';
import { filterOldTransactions, fixInstallments, getRawTransaction, sortTransactionsByDate } from './transactions';
import { TransactionStatuses, TransactionTypes, type Transaction } from '../transactions';

function createTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    type: TransactionTypes.Normal,
    date: '2024-03-01T00:00:00.000Z',
    processedDate: '2024-03-01T00:00:00.000Z',
    originalAmount: -10,
    originalCurrency: 'ILS',
    chargedAmount: -10,
    description: 'test',
    status: TransactionStatuses.Completed,
    ...overrides,
  };
}

describe('fixInstallments', () => {
  test('moves non-initial installments to their actual month', () => {
    const [fixed] = fixInstallments([
      createTransaction({
        type: TransactionTypes.Installments,
        date: '2024-01-15T10:00:00.000Z',
        installments: { number: 2, total: 3 },
      }),
    ]);

    expect(fixed.date).toBe('2024-02-15T10:00:00.000Z');
  });

  test('leaves normal, initial installments and already-fixed transactions untouched', () => {
    const transactions = [
      createTransaction({ date: '2024-01-15T10:00:00.000Z' }),
      createTransaction({
        type: TransactionTypes.Installments,
        date: '2024-01-15T10:00:00.000Z',
        installments: { number: 1, total: 3 },
      }),
      createTransaction({
        type: TransactionTypes.Installments,
        date: '2024-01-15T10:00:00.000Z',
      }),
    ];

    expect(fixInstallments(transactions).map(txn => txn.date)).toEqual(transactions.map(txn => txn.date));
  });
});

describe('sortTransactionsByDate', () => {
  test('sorts without mutating the input', () => {
    const input = [
      createTransaction({ date: '2024-03-01T00:00:00.000Z' }),
      createTransaction({ date: '2024-01-01T00:00:00.000Z' }),
    ];

    expect(sortTransactionsByDate(input).map(txn => txn.date)).toEqual([
      '2024-01-01T00:00:00.000Z',
      '2024-03-01T00:00:00.000Z',
    ]);
    expect(input[0].date).toBe('2024-03-01T00:00:00.000Z');
  });
});

describe('filterOldTransactions', () => {
  const startMoment = ilMoment('2024-02-01');

  test('keeps transactions on or after the start date', () => {
    const transactions = [
      createTransaction({ date: '2024-01-01T00:00:00.000Z' }),
      createTransaction({ date: '2024-02-01T00:00:00.000Z' }),
      createTransaction({ date: '2024-03-01T00:00:00.000Z' }),
    ];

    expect(filterOldTransactions(transactions, startMoment, false)).toHaveLength(2);
  });

  test('only keeps normal and initial installment transactions when combining installments', () => {
    const transactions = [
      createTransaction({ date: '2024-03-01T00:00:00.000Z' }),
      createTransaction({
        type: TransactionTypes.Installments,
        date: '2024-03-01T00:00:00.000Z',
        installments: { number: 1, total: 3 },
      }),
      createTransaction({
        type: TransactionTypes.Installments,
        date: '2024-03-01T00:00:00.000Z',
        installments: { number: 2, total: 3 },
      }),
    ];

    expect(filterOldTransactions(transactions, startMoment, true)).toHaveLength(2);
  });
});

describe('getRawTransaction', () => {
  test('cleans empty values from a single object', () => {
    expect(getRawTransaction({ a: 1, b: '', c: null, d: undefined, e: [], f: { g: null, h: 2 } })).toEqual({
      a: 1,
      f: { h: 2 },
    });
  });

  test('extends existing raw transaction object and array values', () => {
    expect(getRawTransaction({ a: 1 }, { rawTransaction: { b: 2 } })).toEqual([{ b: 2 }, { a: 1 }]);
    expect(getRawTransaction({ a: 1 }, { rawTransaction: [{ b: 2 }] })).toEqual([{ b: 2 }, { a: 1 }]);
  });
});
