import { scrapeAccounts } from './base-beinleumi-group';

describe('Beinleumi scrapeAccounts isolation', () => {
  test('returns healthy accounts when one account fails', async () => {
    const selectAccount = jest.fn().mockResolvedValue(undefined);
    const fetchAccount = jest.fn((accountId: string) =>
      accountId === 'bad' ? Promise.reject(new Error('boom')) : Promise.resolve({ accountNumber: accountId }),
    );

    const result = await scrapeAccounts(['one', 'bad', 'two'], selectAccount, fetchAccount);

    expect(result.accounts).toEqual([{ accountNumber: 'one' }, { accountNumber: 'two' }]);
    expect(result.errors).toHaveLength(1);
    expect(selectAccount).toHaveBeenCalledTimes(3);
  });

  test('returns no accounts and all errors when every account fails', async () => {
    const fetchAccount = jest.fn().mockRejectedValue(new Error('boom'));

    const result = await scrapeAccounts(['one', 'two'], jest.fn().mockResolvedValue(undefined), fetchAccount);

    expect(result.accounts).toEqual([]);
    expect(result.errors).toHaveLength(2);
  });
});
