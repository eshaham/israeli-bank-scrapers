import { TransactionStatuses, TransactionTypes } from '../transactions';
import { convertPendingRow } from './mizrahi';

describe('Mizrahi convertPendingRow', () => {
  test('parses a debit row from the debit column as a negative amount', () => {
    const txn = convertPendingRow(['15/09/26', 'חיוב ויזה כאל עתידי', "ש''ח", '', '6,883.17', '1', '002', '']);

    expect(txn).toMatchObject({
      type: TransactionTypes.Normal,
      status: TransactionStatuses.Pending,
      description: 'חיוב ויזה כאל עתידי',
      originalAmount: -6883.17,
      chargedAmount: -6883.17,
      originalCurrency: 'ILS',
    });
    expect(txn?.date).toBe(txn?.processedDate);
    expect(new Date(txn!.date).toISOString()).toBe(txn!.date);
  });

  test('parses a credit row from the credit column as a positive amount', () => {
    const txn = convertPendingRow(['10/09/26', 'desc', "ש''ח", '250.00', '', '1', '001', '']);

    expect(txn?.originalAmount).toBe(250);
    expect(txn?.chargedAmount).toBe(250);
  });

  test('uses the parsing helper for formatted amounts', () => {
    const txn = convertPendingRow(['15/09/26', 'desc', "ש''ח", '', ' 1,234.56 ', '1', '002', '']);

    expect(txn?.chargedAmount).toBe(-1234.56);
  });

  test('drops a row with an empty or invalid date', () => {
    expect(convertPendingRow(['', 'desc', "ש''ח", '', '6,883.17', '1', '002', ''])).toBeUndefined();
    expect(convertPendingRow(['not-a-date', 'desc', "ש''ח", '', '6,883.17', '1', '002', ''])).toBeUndefined();
  });

  test('drops a row with no parsable amount in either column', () => {
    expect(convertPendingRow(['15/09/26', 'desc', "ש''ח", '', '', '1', '002', ''])).toBeUndefined();
    expect(convertPendingRow(['15/09/26', 'desc', "ש''ח", 'abc', '', '1', '002', ''])).toBeUndefined();
  });
});
