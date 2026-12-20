import { CompanyTypes } from '../definitions';
import VisaCalScraper from './visa-cal';

function createScraperWithInitData(initData: unknown) {
  const scraper = new VisaCalScraper({
    companyId: CompanyTypes.visaCal,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
  (scraper as any).page = {
    evaluate: jest.fn().mockResolvedValue(JSON.stringify(initData)),
  };
  return scraper;
}

describe('Visa Cal getCards', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('maps cards from the init session storage data', async () => {
    const scraper = createScraperWithInitData({
      result: {
        cards: [
          { cardUniqueId: 'card-1', last4Digits: '1234', extra: 'ignored' },
          { cardUniqueId: 'card-2', last4Digits: '5678' },
        ],
      },
    });

    await expect(scraper.getCards()).resolves.toEqual([
      { cardUniqueId: 'card-1', last4Digits: '1234' },
      { cardUniqueId: 'card-2', last4Digits: '5678' },
    ]);
  });

  test('returns an empty list when the cards array is empty', async () => {
    const scraper = createScraperWithInitData({ result: { cards: [] } });

    await expect(scraper.getCards()).resolves.toEqual([]);
  });

  test('skips null entries in the cards array', async () => {
    const scraper = createScraperWithInitData({
      result: { cards: [null, { cardUniqueId: 'card-1', last4Digits: '1234' }] },
    });

    await expect(scraper.getCards()).resolves.toEqual([{ cardUniqueId: 'card-1', last4Digits: '1234' }]);
  });

  test('throws a clear error when init data has no cards array', async () => {
    const scraper = createScraperWithInitData({ result: {} });

    await expect(scraper.getCards()).rejects.toThrow('could not find cards in "init" data');
  });
});
