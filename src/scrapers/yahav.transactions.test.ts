import { ISO_DATE_REGEX } from '../constants';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { convertTransactions, handleTransactionRow } from './yahav';

function row(overrides: Record<string, unknown> = {}) {
  return {
    date: '15/03/2024',
    reference: '12345',
    description: 'Shop',
    debit: '',
    credit: '1,234.56',
    memo: '',
    status: TransactionStatuses.Completed,
    ...overrides,
  } as any;
}

describe('Yahav convertTransactions', () => {
  test('maps a row to a transaction using the shared amount parser', () => {
    const [txn] = convertTransactions([row()]);

    expect(txn).toMatchObject({
      type: TransactionTypes.Normal,
      identifier: 12345,
      originalAmount: 1234.56,
      chargedAmount: 1234.56,
      originalCurrency: 'ILS',
      description: 'Shop',
      status: TransactionStatuses.Completed,
    });
    expect(txn.date).toBe(txn.processedDate);
    expect(txn.date).toMatch(ISO_DATE_REGEX);
  });

  test('subtracts debit from credit', () => {
    const [txn] = convertTransactions([row({ credit: '1,000', debit: '250.50' })]);

    expect(txn.originalAmount).toBe(749.5);
  });

  test('drops rows with a missing or invalid date', () => {
    expect(convertTransactions([null as any, row({ date: '' }), row({ date: 'not-a-date' }), row()])).toHaveLength(1);
  });

  test('does not produce null dates for malformed rows', () => {
    const result = convertTransactions([row({ date: undefined }), row({ date: null })]);

    expect(result).toEqual([]);
  });

  test('includes raw transaction only when requested', () => {
    const withRaw = convertTransactions([row()], { includeRawTransaction: true } as any);
    const withoutRaw = convertTransactions([row()], { includeRawTransaction: false } as any);

    expect(withRaw[0].rawTransaction).toBeDefined();
    expect(withoutRaw[0].rawTransaction).toBeUndefined();
  });
});

describe('Yahav handleTransactionRow', () => {
  test('parses a complete row and strips non-digits from the reference', () => {
    const txns: any[] = [];
    handleTransactionRow(txns, { id: '1', innerDivs: ['', '15/03/2024', 'ref-123', 'desc', '10', '20'] });

    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({
      date: '15/03/2024',
      reference: '123',
      description: 'desc',
      debit: '10',
      credit: '20',
    });
  });

  test('skips rows missing required cells instead of throwing', () => {
    const txns: any[] = [];
    expect(() => handleTransactionRow(txns, { id: '1', innerDivs: ['', '15/03/2024', 'ref'] })).not.toThrow();
    expect(() => handleTransactionRow(txns, null as any)).not.toThrow();
    expect(txns).toEqual([]);
  });
});
