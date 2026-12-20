import { CompanyTypes } from '../definitions';
import { fetchGraphql } from '../helpers/fetch';
import { ScraperErrorTypes } from './errors';
import { GET_CUSTOMER, GET_MOVEMENTS } from './one-zero-queries';
import OneZeroScraper from './one-zero';

jest.mock('../helpers/fetch', () => ({
  fetchGraphql: jest.fn(),
  fetchPost: jest.fn(),
}));

const mockFetchGraphql = fetchGraphql as jest.MockedFunction<typeof fetchGraphql>;

function createScraper() {
  const scraper = new OneZeroScraper({
    companyId: CompanyTypes.oneZero,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
  (scraper as any).accessToken = 'token';
  return scraper;
}

describe('OneZero fetchData customer/portfolio handling', () => {
  beforeEach(() => {
    mockFetchGraphql.mockReset();
  });

  test('returns an error result when the customer list is empty', async () => {
    mockFetchGraphql.mockResolvedValue({ customer: [] });

    await expect(createScraper().fetchData()).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'No customer data found',
    });
    expect(mockFetchGraphql).toHaveBeenCalledTimes(1);
  });

  test('skips portfolios without accounts instead of throwing', async () => {
    mockFetchGraphql.mockImplementation((_url: string, query: string) => {
      if (query === GET_CUSTOMER) {
        return Promise.resolve({
          customer: [
            {
              portfolios: [
                { portfolioId: 'empty', portfolioNum: '000', accounts: [] },
                {
                  portfolioId: 'valid',
                  portfolioNum: '111',
                  accounts: [{ accountId: 'acc-1' }],
                },
              ],
            },
          ],
        });
      }
      if (query === GET_MOVEMENTS) {
        return Promise.resolve({
          movements: {
            movements: [],
            pagination: { hasMore: false, cursor: null },
          },
        });
      }
      return Promise.reject(new Error('unexpected query'));
    });

    await expect(createScraper().fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: '111', balance: 0, txns: [] }],
    });
    expect(mockFetchGraphql).toHaveBeenCalledTimes(2);
  });

  test('tolerates null customers, null portfolios, and null accounts', async () => {
    mockFetchGraphql.mockResolvedValue({
      customer: [
        null,
        {
          portfolios: [null, { portfolioId: 'empty', portfolioNum: '000', accounts: [null] }],
        },
      ],
    });

    await expect(createScraper().fetchData()).resolves.toEqual({
      success: true,
      accounts: [],
    });
  });

  test('uses the first non-null account when an earlier account entry is null', async () => {
    mockFetchGraphql.mockImplementation((_url: string, query: string) => {
      if (query === GET_CUSTOMER) {
        return Promise.resolve({
          customer: [
            {
              portfolios: [
                {
                  portfolioId: 'valid',
                  portfolioNum: '111',
                  accounts: [null, { accountId: 'good' }],
                },
              ],
            },
          ],
        });
      }
      if (query === GET_MOVEMENTS) {
        return Promise.resolve({
          movements: { movements: [], pagination: { hasMore: false, cursor: null } },
        });
      }
      return Promise.reject(new Error('unexpected query'));
    });

    await expect(createScraper().fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: '111', balance: 0, txns: [] }],
    });
  });

  test('returns successful portfolios when another portfolio request fails', async () => {
    mockFetchGraphql.mockImplementation((_url: string, query: string, variables: any) => {
      if (query === GET_CUSTOMER) {
        return Promise.resolve({
          customer: [
            {
              portfolios: [
                { portfolioId: 'failing', portfolioNum: '000', accounts: [{ accountId: 'bad' }] },
                { portfolioId: 'valid', portfolioNum: '111', accounts: [{ accountId: 'good' }] },
              ],
            },
          ],
        });
      }
      if (query === GET_MOVEMENTS) {
        if (variables.portfolioId === 'failing') {
          return Promise.reject(new Error('portfolio failed'));
        }
        return Promise.resolve({
          movements: { movements: [], pagination: { hasMore: false, cursor: null } },
        });
      }
      return Promise.reject(new Error('unexpected query'));
    });

    await expect(createScraper().fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: '111', balance: 0, txns: [] }],
    });
  });
});
