import { ISO_DATE_REGEX } from '../constants';
import { convertTransactions, getAccountTransactions } from './hapoalim';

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
