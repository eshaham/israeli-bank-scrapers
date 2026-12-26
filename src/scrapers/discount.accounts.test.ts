import { fetchAccountData } from './discount';

function createPage() {
  return {
    evaluate: jest.fn((_fn: unknown, ...args: unknown[]) => {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] as { url?: string } | undefined)?.url;
      if (url?.includes('/userAccountsData')) {
        return Promise.resolve([
          JSON.stringify({
            UserAccountsData: {
              UserAccounts: [
                null,
                {},
                { NewAccountInfo: { AccountID: '111' } },
                { NewAccountInfo: { AccountID: '222' } },
              ],
            },
          }),
          200,
        ]);
      }
      if (url?.includes('/lastTransactions/111/')) {
        return Promise.resolve(['server error', 500]);
      }
      if (url?.includes('/lastTransactions/222/')) {
        return Promise.resolve([
          JSON.stringify({
            CurrentAccountLastTransactions: {
              OperationEntry: [],
              FutureTransactionsBlock: { FutureTransactionEntry: [] },
              CurrentAccountInfo: { AccountBalance: 123 },
            },
          }),
          200,
        ]);
      }
      return Promise.reject(new Error(`unexpected url ${url}`));
    }),
  };
}

describe('Discount fetchAccountData account isolation', () => {
  test('returns healthy accounts when one account fails', async () => {
    const page = createPage();

    const result = await fetchAccountData(
      page as any,
      {
        companyId: 'discount',
        startDate: new Date('2026-01-01T00:00:00Z'),
      } as any,
    );

    expect(result).toEqual({
      success: true,
      accounts: [{ accountNumber: '222', balance: 123, txns: [] }],
    });
  });
});
