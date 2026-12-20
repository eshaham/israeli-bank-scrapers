import moment from 'moment';
import { fetchTransactionsForMonth } from './max';

describe('Max fetchTransactionsForMonth', () => {
  test('returns an empty map when the month response has no transactions array', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([JSON.stringify({ result: {} }), 200]),
      url: jest.fn().mockReturnValue('https://onlinelcapi.max.co.il/test'),
    };

    await expect(fetchTransactionsForMonth(page as any, moment('2026-01-15'))).resolves.toEqual({});
  });

  test('returns an empty map when the month response has no result', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([JSON.stringify({}), 200]),
      url: jest.fn().mockReturnValue('https://onlinelcapi.max.co.il/test'),
    };

    await expect(fetchTransactionsForMonth(page as any, moment('2026-01-15'))).resolves.toEqual({});
  });

  test('skips null transaction entries instead of throwing', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([JSON.stringify({ result: { transactions: [null] } }), 200]),
      url: jest.fn().mockReturnValue('https://onlinelcapi.max.co.il/test'),
    };

    await expect(fetchTransactionsForMonth(page as any, moment('2026-01-15'))).resolves.toEqual({});
  });

  test('skips transactions missing purchaseDate instead of dating them now', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([
        JSON.stringify({
          result: {
            transactions: [{ planName: 'רגילה', shortCardNumber: '1234', purchaseDate: undefined }],
          },
        }),
        200,
      ]),
      url: jest.fn().mockReturnValue('https://onlinelcapi.max.co.il/test'),
    };

    await expect(fetchTransactionsForMonth(page as any, moment('2026-01-15'))).resolves.toEqual({});
  });

  test('skips transactions missing shortCardNumber instead of creating an undefined account', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([
        JSON.stringify({
          result: {
            transactions: [{ planName: 'רגילה', purchaseDate: '2026-01-01T00:00:00Z', shortCardNumber: undefined }],
          },
        }),
        200,
      ]),
      url: jest.fn().mockReturnValue('https://onlinelcapi.max.co.il/test'),
    };

    await expect(fetchTransactionsForMonth(page as any, moment('2026-01-15'))).resolves.toEqual({});
  });
});
