import { TransactionStatuses } from '../../transactions';
import { extractTransactionsFromPage, normalizeAccountIds, scrapeAccounts } from './leumi';

describe('Leumi scrapeAccounts isolation', () => {
  test('returns healthy accounts when one account fails', async () => {
    const fetchAccount = jest.fn((accountId: string) =>
      accountId === 'bad' ? Promise.reject(new Error('boom')) : Promise.resolve({ accountNumber: accountId }),
    );

    const result = await scrapeAccounts(
      ['123456', 'bad', '789012'],
      jest.fn().mockResolvedValue(undefined),
      fetchAccount,
    );

    expect(result.accounts).toEqual([{ accountNumber: '123456' }, { accountNumber: '789012' }]);
    expect(result.errors).toHaveLength(1);
  });
});

describe('Leumi normalizeAccountIds', () => {
  test('trims values and drops null and whitespace-only entries', () => {
    expect(normalizeAccountIds([' 123/456 ', null, '', '   ', '789'])).toEqual(['123/456', '789']);
  });
});

describe('Leumi extractTransactionsFromPage', () => {
  test.each([[null], [undefined], [[]]])('returns an empty list for %j', transactions => {
    expect(extractTransactionsFromPage(transactions as any, TransactionStatuses.Completed)).toEqual([]);
  });

  test('drops rows with a missing or invalid DateUTC instead of dating them now', () => {
    const rows = [
      { DateUTC: undefined, Amount: 10 },
      { DateUTC: 'not-a-date', Amount: 20 },
      { DateUTC: '2026-01-01T00:00:00Z', Amount: 30, Description: 'Valid' },
    ];

    const result = extractTransactionsFromPage(rows, TransactionStatuses.Completed);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      date: '2026-01-01T00:00:00.000Z',
      description: 'Valid',
      chargedAmount: 30,
    });
  });
});
