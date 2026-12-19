import { CompanyTypes } from '../definitions';
import { fetchGraphql } from '../helpers/fetch';
import OneZeroScraper from './one-zero';

jest.mock('../helpers/fetch', () => ({
  fetchGraphql: jest.fn(),
  fetchPost: jest.fn(),
}));

const mockFetchGraphql = fetchGraphql as jest.MockedFunction<typeof fetchGraphql>;

const portfolio = {
  portfolioId: 'portfolio-1',
  portfolioNum: '12345',
  accounts: [{ accountId: 'account-1' }],
};

function movement(movementId: string, movementTimestamp: string, runningBalance: string) {
  return {
    movementId,
    movementTimestamp,
    runningBalance,
    valueDate: movementTimestamp,
    movementAmount: '10.5',
    movementCurrency: 'ILS',
    creditDebit: 'DEBIT',
    description: 'Coffee',
    accountId: 'account-1',
    bankCurrencyAmount: '10.5',
    bookingDate: movementTimestamp,
    conversionRate: '1',
    isReversed: false,
  };
}

function createScraper() {
  const scraper = new OneZeroScraper({
    companyId: CompanyTypes.oneZero,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
  (scraper as any).accessToken = 'token';
  return scraper;
}

describe('OneZero movement pagination', () => {
  beforeEach(() => {
    mockFetchGraphql.mockReset();
  });

  test('stops when the server returns an empty page with hasMore still true', async () => {
    mockFetchGraphql.mockResolvedValue({
      movements: { movements: [], pagination: { hasMore: true, cursor: 'next' } },
    });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(mockFetchGraphql).toHaveBeenCalledTimes(1);
    expect(account).toEqual({
      accountNumber: '12345',
      balance: 0,
      txns: [],
    });
  });

  test('stops and does not duplicate a page when the cursor does not advance', async () => {
    const page = {
      movements: [movement('m1', '2026-06-01T00:00:00Z', '100')],
      pagination: { hasMore: true, cursor: 'same-cursor' },
    };
    mockFetchGraphql.mockResolvedValue({ movements: page });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(mockFetchGraphql).toHaveBeenCalledTimes(2);
    expect(account.txns).toHaveLength(1);
    expect(account.txns[0].identifier).toBe('m1');
  });

  test('collects all pages when the cursor advances normally and hasMore becomes false', async () => {
    mockFetchGraphql
      .mockResolvedValueOnce({
        movements: {
          movements: [movement('newer', '2026-02-01T00:00:00Z', '90')],
          pagination: { hasMore: true, cursor: 'cursor-1' },
        },
      })
      .mockResolvedValueOnce({
        movements: {
          movements: [movement('older', '2026-01-15T00:00:00Z', '100')],
          pagination: { hasMore: false, cursor: 'cursor-2' },
        },
      });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(mockFetchGraphql).toHaveBeenCalledTimes(2);
    expect(account.txns.map((txn: any) => txn.identifier)).toEqual(['older', 'newer']);
    expect(account.balance).toBe(90);
  });
});
