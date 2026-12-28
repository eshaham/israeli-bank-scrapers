import { CompanyTypes } from '../definitions';
import VisaCalScraper from './visa-cal';

describe('Visa Cal fetchData card isolation', () => {
  test('returns healthy cards when one card fails', async () => {
    const scraper = new VisaCalScraper({
      companyId: CompanyTypes.visaCal,
      startDate: new Date('2026-01-01T00:00:00Z'),
    });
    (scraper as any).getCards = jest.fn().mockResolvedValue([
      { cardUniqueId: 'good', last4Digits: '1111' },
      { cardUniqueId: 'bad', last4Digits: '2222' },
    ]);
    (scraper as any).getXSiteId = jest.fn().mockResolvedValue('site-id');
    (scraper as any).getAuthorizationHeader = jest.fn().mockResolvedValue('CALAuthScheme token');
    (scraper as any).fetchCardData = jest.fn((card: { cardUniqueId: string }) =>
      card.cardUniqueId === 'bad'
        ? Promise.reject(new Error('card failed'))
        : Promise.resolve({ accountNumber: '1111', txns: [] }),
    );

    await expect(scraper.fetchData()).resolves.toEqual({
      success: true,
      accounts: [{ accountNumber: '1111', txns: [] }],
    });
  });

  test('fetches cards one at a time with a pause between them', async () => {
    jest.useFakeTimers();
    try {
      const firstCard = { cardUniqueId: 'first', last4Digits: '1111' };
      const secondCard = { cardUniqueId: 'second', last4Digits: '2222' };
      const scraper = new VisaCalScraper({
        companyId: CompanyTypes.visaCal,
        startDate: new Date('2026-01-01T00:00:00Z'),
      });
      const fetchCardData = jest.fn((card: { last4Digits: string }) =>
        Promise.resolve({ accountNumber: card.last4Digits, txns: [] }),
      );
      (scraper as any).getCards = jest.fn().mockResolvedValue([firstCard, secondCard]);
      (scraper as any).getXSiteId = jest.fn().mockResolvedValue('site-id');
      (scraper as any).getAuthorizationHeader = jest.fn().mockResolvedValue('CALAuthScheme token');
      (scraper as any).fetchCardData = fetchCardData;

      const promise = scraper.fetchData();
      await jest.advanceTimersByTimeAsync(0);

      expect(fetchCardData).toHaveBeenCalledTimes(1);
      expect(fetchCardData.mock.calls[0][0]).toBe(firstCard);

      await jest.advanceTimersByTimeAsync(299);
      expect(fetchCardData).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toEqual({
        success: true,
        accounts: [
          { accountNumber: '1111', txns: [] },
          { accountNumber: '2222', txns: [] },
        ],
      });
      expect(fetchCardData).toHaveBeenCalledTimes(2);
      expect(fetchCardData.mock.calls[1][0]).toBe(secondCard);
    } finally {
      jest.useRealTimers();
    }
  });
});
