import { TransactionTypes } from '../transactions';
import { getTransactionType } from './max';

describe('Max getTransactionType whitespace normalization', () => {
  test('normalizes multiple tabs and repeated whitespace around plan words', () => {
    expect(getTransactionType('עסקת\t\t30\tפלוס', 2)).toBe(TransactionTypes.Normal);
    expect(getTransactionType('תשלום\t\tחודשי', 2)).toBe(TransactionTypes.Normal);
  });

  test('still maps single-tab and plain plan names', () => {
    expect(getTransactionType('עסקת\t30 פלוס', 2)).toBe(TransactionTypes.Normal);
    expect(getTransactionType('תשלומים', 5)).toBe(TransactionTypes.Installments);
  });
});
