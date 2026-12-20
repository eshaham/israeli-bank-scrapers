import { TransactionStatuses } from '../../transactions';
import { extractTransactionsFromPage } from './leumi';

describe('Leumi extractTransactionsFromPage', () => {
  test.each([[null], [undefined], [[]]])('returns an empty list for %j', transactions => {
    expect(extractTransactionsFromPage(transactions as any, TransactionStatuses.Completed)).toEqual([]);
  });
});
