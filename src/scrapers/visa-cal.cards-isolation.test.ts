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
});
