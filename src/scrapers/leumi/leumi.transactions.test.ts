import { TransactionStatuses } from '../../transactions';
import { extractTransactionsFromPage, normalizeAccountIds } from './leumi';

describe('Leumi normalizeAccountIds', () => {
  test('trims values and drops null and whitespace-only entries', () => {
    expect(normalizeAccountIds([' 123/456 ', null, '', '   ', '789'])).toEqual(['123/456', '789']);
  });
});

describe('Leumi extractTransactionsFromPage', () => {
  test.each([[null], [undefined], [[]]])('returns an empty list for %j', transactions => {
    expect(extractTransactionsFromPage(transactions as any, TransactionStatuses.Completed)).toEqual([]);
  });
});
