import moment from 'moment';
import { getTransactionsUrl } from './max';

describe('Max transactions URL', () => {
  test.each([
    ['2026-01-15', '2026-01-01'],
    ['2026-09-30', '2026-09-01'],
    ['2026-12-01', '2026-12-01'],
  ])('zero-pads the month for %s', (monthIso, expectedDate) => {
    const url = new URL(getTransactionsUrl(moment(monthIso)));

    const filterData = JSON.parse(url.searchParams.get('filterData') || '{}');

    expect(filterData.date).toBe(expectedDate);
  });
});
