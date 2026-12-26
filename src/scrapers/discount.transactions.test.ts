import { ISO_DATE_REGEX } from '../constants';
import { TransactionStatuses } from '../transactions';
import { convertTransactions } from './discount';

function rawTransaction(overrides: Record<string, unknown> = {}) {
  return {
    OperationNumber: 1,
    OperationDate: '20260101',
    ValueDate: '20260102',
    OperationAmount: -100,
    OperationDescriptionToDisplay: 'Shop',
    ...overrides,
  } as any;
}

describe('Discount convertTransactions dates', () => {
  test('maps operation and value dates to ISO timestamps', () => {
    const [txn] = convertTransactions([rawTransaction()], TransactionStatuses.Completed);

    expect(txn.date).toMatch(ISO_DATE_REGEX);
    expect(txn.processedDate).toMatch(ISO_DATE_REGEX);
    expect(txn.processedDate).not.toBe(txn.date);
  });

  test('falls back to OperationDate when ValueDate is missing or invalid', () => {
    const [withoutValue] = convertTransactions(
      [rawTransaction({ ValueDate: undefined })],
      TransactionStatuses.Completed,
    );
    expect(withoutValue.processedDate).toBe(withoutValue.date);

    const [invalidValue] = convertTransactions(
      [rawTransaction({ ValueDate: 'not-a-date' })],
      TransactionStatuses.Completed,
    );
    expect(invalidValue.processedDate).toBe(invalidValue.date);
  });

  test('drops transactions with missing or invalid OperationDate', () => {
    expect(
      convertTransactions(
        [null, rawTransaction({ OperationDate: undefined }), rawTransaction({ OperationDate: 'bad' })],
        TransactionStatuses.Completed,
      ),
    ).toEqual([]);
  });
});
