import { CompanyTypes } from '../definitions';
import { fetchGraphql } from '../helpers/fetch';
import { TransactionStatuses, TransactionTypes } from '../transactions';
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

function movement(
  movementId: string,
  movementTimestamp: string,
  runningBalance: string,
  overrides: Record<string, unknown> = {},
) {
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
    ...overrides,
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

  test('skips null movement entries in partial responses', async () => {
    mockFetchGraphql.mockResolvedValue({
      movements: {
        movements: [null, movement('only-one', '2026-02-01T00:00:00Z', '100')],
        pagination: { hasMore: false, cursor: null },
      },
    });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(account.txns).toHaveLength(1);
    expect(account.txns[0].identifier).toBe('only-one');
  });

  test('stops cleanly when the server returns a response without movement data', async () => {
    mockFetchGraphql.mockResolvedValue({});

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(account).toEqual({
      accountNumber: '12345',
      balance: 0,
      txns: [],
    });
  });

  test('defaults a missing movement description to an empty string', async () => {
    mockFetchGraphql.mockResolvedValue({
      movements: {
        movements: [
          movement('missing-description', '2026-02-01T00:00:00Z', '100', {
            description: undefined,
          }),
        ],
        pagination: { hasMore: false, cursor: null },
      },
    });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(account.txns).toHaveLength(1);
    expect(account.txns[0].identifier).toBe('missing-description');
    expect(account.txns[0].description).toBe('');
  });

  test('maps debit/credit signs and reverses LTR-marked Hebrew descriptions', async () => {
    mockFetchGraphql.mockResolvedValue({
      movements: {
        movements: [
          movement('debit', '2026-02-01T00:00:00Z', '90', {
            creditDebit: 'DEBIT',
            movementAmount: '12.34',
            description: '\u202dםולש',
            valueDate: '2026-02-01',
          }),
          movement('credit', '2026-02-02T00:00:00Z', '100', {
            creditDebit: 'CREDIT',
            movementAmount: '25.5',
            description: ' salary ',
            valueDate: '2026-02-02',
          }),
        ],
        pagination: { hasMore: false, cursor: null },
      },
    });

    const account = await (createScraper() as any).fetchPortfolioMovements(portfolio, new Date('2026-01-01T00:00:00Z'));

    expect(account.balance).toBe(100);
    expect(account.txns).toEqual([
      expect.objectContaining({
        identifier: 'debit',
        date: '2026-02-01',
        processedDate: '2026-02-01T00:00:00Z',
        chargedAmount: -12.34,
        originalAmount: -12.34,
        description: 'שלום',
        status: TransactionStatuses.Completed,
        type: TransactionTypes.Normal,
      }),
      expect.objectContaining({
        identifier: 'credit',
        date: '2026-02-02',
        processedDate: '2026-02-02T00:00:00Z',
        chargedAmount: 25.5,
        originalAmount: 25.5,
        description: 'salary',
        status: TransactionStatuses.Completed,
        type: TransactionTypes.Normal,
      }),
    ]);
  });
});
