import { fetchAccountData } from './hapoalim';

function createPage() {
  let restContextCalls = 0;
  const page = {
    cookies: jest.fn().mockResolvedValue([]),
    evaluate: jest.fn((_fn: unknown, ...args: unknown[]) => {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] as { url?: string } | undefined)?.url;
      if (!url) {
        restContextCalls += 1;
        return Promise.resolve(restContextCalls === 1 ? true : '/restContext');
      }
      if (url.includes('/ServerServices/general/accounts')) {
        return Promise.resolve([
          JSON.stringify([
            null,
            {},
            {
              bankNumber: '12',
              branchNumber: '345',
              accountNumber: '111',
              accountClosingReasonCode: 0,
            },
            {
              bankNumber: '12',
              branchNumber: '345',
              accountNumber: '222',
              accountClosingReasonCode: 0,
            },
          ]),
          200,
        ]);
      }
      if (url.includes('/current-account/composite/balanceAndCreditLimit')) {
        if (url.includes('12-345-111')) {
          return Promise.resolve(['server error', 500]);
        }
        return Promise.resolve([JSON.stringify({ currentBalance: 500 }), 200]);
      }
      if (url.includes('/current-account/transactions')) {
        return Promise.resolve([JSON.stringify({ transactions: [] }), 200]);
      }
      return Promise.reject(new Error(`unexpected url ${url}`));
    }),
  };
  return page;
}

describe('Hapoalim fetchAccountData account isolation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('returns healthy accounts when one account fails', async () => {
    const page = createPage();

    const result = await fetchAccountData(page as any, 'https://base.example', {
      companyId: 'hapoalim',
      startDate: new Date('2026-01-01T00:00:00Z'),
    } as any);

    expect(result).toEqual({
      success: true,
      accounts: [{ accountNumber: '12-345-222', balance: 500, txns: [] }],
    });
  });
});
