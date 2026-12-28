import { ISO_DATE_REGEX } from '../constants';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { convertTransactions } from './beyahad-bishvilha';

function rawTransaction(overrides: Record<string, unknown> = {}) {
  return {
    date: '01/02/26',
    identifier: 'txn-1',
    description: 'Shop',
    type: 'normal',
    chargedAmount: '₪ 100',
    ...overrides,
  } as any;
}

describe('Beyahad Bishvilha convertTransactions', () => {
  test('maps a valid raw transaction to an ISO-dated transaction', () => {
    const [txn] = convertTransactions([rawTransaction()]);

    expect(txn).toMatchObject({
      type: TransactionTypes.Normal,
      status: TransactionStatuses.Completed,
      identifier: 'txn-1',
      description: 'Shop',
      chargedAmount: 100,
      originalAmount: 100,
    });
    expect(txn.date).toMatch(ISO_DATE_REGEX);
    expect(txn.processedDate).toBe(txn.date);
  });

  test('drops null or invalid-date rows', () => {
    expect(
      convertTransactions([null, rawTransaction({ date: undefined }), rawTransaction({ date: 'not-a-date' })] as any),
    ).toEqual([]);
  });
});
