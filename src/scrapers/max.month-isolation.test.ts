import moment from 'moment';
import { scrapeMonths } from './max';

describe('Max scrapeMonths isolation', () => {
  test('returns healthy month results when one month fails', async () => {
    const months = [moment('2026-01-15'), moment('2026-02-15'), moment('2026-03-15')];
    const fetchMonth = jest.fn((month: moment.Moment) =>
      month.month() === 1 ? Promise.reject(new Error('month failed')) : Promise.resolve({ month: month.month() }),
    );

    const result = await scrapeMonths(months, fetchMonth);

    expect(result.results).toEqual([{ month: 0 }, { month: 2 }]);
    expect(result.errors).toHaveLength(1);
    expect(fetchMonth).toHaveBeenCalledTimes(3);
  });

  test('returns all errors when every month fails', async () => {
    const months = [moment('2026-01-15'), moment('2026-02-15')];

    const result = await scrapeMonths(months, jest.fn().mockRejectedValue(new Error('month failed')));

    expect(result.results).toEqual([]);
    expect(result.errors).toHaveLength(2);
  });
});
