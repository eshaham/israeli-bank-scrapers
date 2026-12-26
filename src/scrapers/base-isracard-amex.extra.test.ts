import moment from 'moment';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { getExtraScrapTransaction } from './base-isracard-amex';

const options = { servicesUrl: 'https://example.test/services' };

const transaction = {
  type: TransactionTypes.Normal,
  identifier: 123,
  date: '2026-02-01T00:00:00.000Z',
  processedDate: '2026-03-01T00:00:00.000Z',
  originalAmount: -100,
  originalCurrency: 'ILS',
  chargedAmount: -100,
  chargedCurrency: 'ILS',
  description: 'Shop',
  memo: '',
  status: TransactionStatuses.Completed,
};

describe('Isracard extra scrap error handling', () => {
  test('keeps the original transaction when extra scrap returns a server error', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue(['server error', 500]),
    };

    const result = await getExtraScrapTransaction(page as any, options as any, moment('2026-01-01'), 0, transaction);

    expect(result).toEqual(transaction);
  });
});
