import { ISO_DATE_REGEX } from '../constants';
import { ilMoment } from '../helpers/dates';
import { convertTransactions, fetchTransactionsInRange, getAccountTransactions } from './hapoalim';

describe('Hapoalim convertTransactions', () => {
  test('falls back to the other date when eventDate or valueDate is missing', () => {
    const base = {
      eventAmount: -100,
      eventActivityTypeCode: 1,
      currentBalance: 500,
      pfmDetails: '',
      activityDescription: 'Test',
      referenceNumber: 7,
    };

    const [withoutValueDate] = convertTransactions([{ ...base, eventDate: '20260101', valueDate: undefined }]);
    expect(withoutValueDate.date).toMatch(ISO_DATE_REGEX);
    expect(withoutValueDate.processedDate).toBe(withoutValueDate.date);

    const [withoutEventDate] = convertTransactions([{ ...base, eventDate: undefined, valueDate: '20260102' }]);
    expect(withoutEventDate.date).toMatch(ISO_DATE_REGEX);
    expect(withoutEventDate.date).toBe(withoutEventDate.processedDate);

    const withNoDates = convertTransactions([{ ...base, eventDate: undefined, valueDate: undefined }]);
    expect(withNoDates).toEqual([]);
  });
});

describe('Hapoalim getAccountTransactions', () => {
  test('handles an empty API response when additional transaction information is enabled', async () => {
    const page = {
      cookies: jest.fn().mockResolvedValue([]),
      evaluate: jest.fn().mockResolvedValue([JSON.stringify({}), 200]),
    };

    await expect(
      getAccountTransactions(
        'https://base.example',
        'https://api.example',
        page as any,
        '123',
        '20260101',
        '20260131',
        true,
      ),
    ).resolves.toEqual([]);
  });
});

describe('Hapoalim fetchTransactionsInRange', () => {
  const day = (date: string) => ilMoment(date, 'YYYYMMDD');

  test('splits a full page into smaller ranges and keeps newest-first order', async () => {
    const ranges: string[] = [];
    const fetchRange = jest.fn((start, end) => {
      ranges.push(`${start.format('YYYYMMDD')}-${end.format('YYYYMMDD')}`);
      const ids =
        end.diff(start, 'days') >= 1
          ? [{ date: end.format('YYYYMMDD') }, { date: start.format('YYYYMMDD') }]
          : [{ date: start.format('YYYYMMDD') }];
      return Promise.resolve({ transactions: ids, numItemsPerPage: 2 });
    });

    const result = await fetchTransactionsInRange(fetchRange as any, day('20260101'), day('20260104'));

    expect((result as unknown as Array<{ date: string }>).map(txn => txn.date)).toEqual([
      '20260104',
      '20260103',
      '20260102',
      '20260101',
    ]);
    expect(ranges).toEqual([
      '20260101-20260104',
      '20260101-20260102',
      '20260101-20260101',
      '20260102-20260102',
      '20260103-20260104',
      '20260103-20260103',
      '20260104-20260104',
    ]);
  });

  test('does not split when the response is not full', async () => {
    const fetchRange = jest.fn(() =>
      Promise.resolve({
        transactions: [{ date: '20260102' }],
        numItemsPerPage: 150,
      }),
    );

    const result = await fetchTransactionsInRange(fetchRange as any, day('20260101'), day('20260131'));

    expect(result).toEqual([{ date: '20260102' }]);
    expect(fetchRange).toHaveBeenCalledTimes(1);
  });

  test('stops when a single day is already full', async () => {
    const fetchRange = jest.fn(() =>
      Promise.resolve({
        transactions: [{ date: '20260101' }, { date: '20260101' }],
        numItemsPerPage: 2,
      }),
    );

    const result = await fetchTransactionsInRange(fetchRange as any, day('20260101'), day('20260101'));

    expect(result).toHaveLength(2);
    expect(fetchRange).toHaveBeenCalledTimes(1);
  });
});
