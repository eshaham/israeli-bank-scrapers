import { CompanyTypes } from '../definitions';
import MizrahiScraper from './mizrahi';

const OSH_LINK = 'a[href*="/osh/legacy/legacy-Osh-Main"]';
const TRANSACTIONS_LINK = 'a[href*="/osh/legacy/root-main-osh-p428New"]';
const PENDING_LINK = 'a[href*="/osh/legacy/legacy-Osh-p420"]';
const REQUEST_URL = 'https://mto.mizrahi-tefahot.co.il/OnlinePilot/api/SkyOSH/get428Index';

function createFakeRequest() {
  return {
    postData: () => JSON.stringify({ table: {} }),
    headers: () => ({ mizrahixsrftoken: 'xsrf', 'content-type': 'application/json' }),
  };
}

function createScraper(page: any) {
  const scraper = new MizrahiScraper({
    companyId: CompanyTypes.mizrahi,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
  (scraper as any).page = page;
  return scraper;
}

const transactionsResponse = {
  header: { success: true, messages: [] },
  body: {
    fields: { Yitra: '100' },
    table: { rows: [] },
  },
};

function createPage(options: { pendingLinkPresent?: boolean } = {}) {
  const events: string[] = [];
  const page: any = {
    events,
    waitForSelector: jest.fn().mockResolvedValue({}),
    waitForRequest: jest.fn((url: string) => {
      events.push(`wait:${url}`);
      return Promise.resolve(createFakeRequest());
    }),
    $eval: jest.fn((selector: string) => {
      if (selector === OSH_LINK) events.push('click:osh');
      if (selector === TRANSACTIONS_LINK) events.push('click:transactions');
      return Promise.resolve();
    }),
    $: jest.fn((selector: string) => {
      if (selector === '#dropdownBasic b span') {
        return Promise.resolve({
          getProperty: jest.fn().mockResolvedValue({ jsonValue: jest.fn().mockResolvedValue('12345') }),
        });
      }
      if (selector.includes('/osh/legacy/legacy-Osh-p420')) {
        return Promise.resolve(options.pendingLinkPresent ? { click: jest.fn().mockResolvedValue(undefined) } : null);
      }
      return Promise.resolve(null);
    }),
    evaluate: jest.fn().mockResolvedValue([JSON.stringify(transactionsResponse), 200]),
  };
  return page;
}

describe('Mizrahi fetchAccount request ordering', () => {
  test('registers the transaction request listeners before clicking the transactions link', async () => {
    const page = createPage();
    const scraper = createScraper(page);

    const account = await (scraper as any).fetchAccount();

    const transactionsClickIndex = page.events.indexOf('click:transactions');
    const firstWaitIndex = page.events.indexOf(`wait:${REQUEST_URL}`);
    expect(transactionsClickIndex).toBeGreaterThan(-1);
    expect(firstWaitIndex).toBeGreaterThan(-1);
    expect(firstWaitIndex).toBeLessThan(transactionsClickIndex);
    expect(account.accountNumber).toBe('12345');
    expect(account.balance).toBe(100);
    expect(account.txns).toEqual([]);
  });

  test('reports the underlying reasons when no transaction request is captured', async () => {
    const page = createPage();
    page.waitForRequest.mockImplementation((url: string) => Promise.reject(new Error(`Timed out: ${url}`)));
    const scraper = createScraper(page);

    await expect((scraper as any).fetchAccount()).rejects.toThrow(
      /failed to capture Mizrahi transactions request: Timed out: .*get428Index.*; Timed out: .*get428Index/,
    );
  });

  test('skips pending transactions when the pending link is absent', async () => {
    const page = createPage({ pendingLinkPresent: false });
    const scraper = createScraper(page);

    await expect((scraper as any).fetchAccount()).resolves.toEqual({
      accountNumber: '12345',
      txns: [],
      balance: 100,
    });
    expect(page.$).toHaveBeenCalledWith(PENDING_LINK);
  });

  test('reports a readable error when the API failure response has no messages', async () => {
    const page = createPage({ pendingLinkPresent: false });
    page.evaluate.mockResolvedValue([JSON.stringify({ header: { success: false, messages: [] } }), 200]);
    const scraper = createScraper(page);

    await expect((scraper as any).fetchAccount()).rejects.toThrow('Error fetching transaction. Response message: ');
  });

  test('returns an empty transaction list when the API response has no rows array', async () => {
    const page = createPage({ pendingLinkPresent: false });
    page.evaluate.mockResolvedValue([
      JSON.stringify({ header: { success: true, messages: [] }, body: { fields: {}, table: null } }),
      200,
    ]);
    const scraper = createScraper(page);

    await expect((scraper as any).fetchAccount()).resolves.toEqual({
      accountNumber: '12345',
      txns: [],
      balance: undefined,
    });
  });
});
