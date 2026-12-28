import { type Page } from 'puppeteer';
import { CompanyTypes } from '../definitions';
import AmexScraper from './amex';
import IsracardScraper from './isracard';
import { type ScraperOptions, type ScraperScrapingResult } from './interface';

const CREDENTIALS = {
  id: 'synthetic-id',
  password: 'synthetic-password',
  card6Digits: '123456',
};

const SECRET_VALUES = [CREDENTIALS.id, CREDENTIALS.password, CREDENTIALS.card6Digits, 'synthetic-user'];

const START_DATE = new Date('2026-01-01');

function createLoginPage() {
  const evaluate = jest.fn((_pageFunction: unknown, urlOrRequest?: string | { url?: string }) => {
    const url = typeof urlOrRequest === 'string' ? urlOrRequest : urlOrRequest?.url;

    if (!url) {
      return 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36';
    }

    if (url.includes('reqName=ValidateIdData')) {
      return [
        JSON.stringify({
          Header: { Status: '1' },
          ValidateIdDataBean: { returnCode: '1', userName: 'synthetic-user' },
        }),
        200,
      ];
    }

    return ['<!DOCTYPE html><html>Service unavailable</html>', 200];
  });

  return {
    setRequestInterception: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    goto: jest.fn().mockResolvedValue({ ok: () => true, status: () => 200 }),
    evaluate,
    setUserAgent: jest.fn().mockResolvedValue(undefined),
    setCacheEnabled: jest.fn().mockResolvedValue(undefined),
  };
}

class TestIsracardScraper extends IsracardScraper {
  constructor(options: ScraperOptions, page: Page) {
    super(options);
    this.page = page;
  }

  initialize() {
    return Promise.resolve();
  }

  terminate() {
    return Promise.resolve();
  }
}

class TestAmexScraper extends AmexScraper {
  constructor(options: ScraperOptions, page: Page) {
    super(options);
    this.page = page;
  }

  initialize() {
    return Promise.resolve();
  }

  terminate() {
    return Promise.resolve();
  }
}

const scraperCases: Array<{
  name: string;
  create: (page: Page) => { scrape(credentials: typeof CREDENTIALS): Promise<ScraperScrapingResult> };
}> = [
  {
    name: 'Isracard',
    create: page => new TestIsracardScraper({ companyId: CompanyTypes.isracard, startDate: START_DATE }, page),
  },
  {
    name: 'Amex',
    create: page => new TestAmexScraper({ companyId: CompanyTypes.amex, startDate: START_DATE }, page),
  },
];

for (const { name, create } of scraperCases) {
  describe(`${name} scrape error redaction`, () => {
    test('does not expose login credentials in the parse error', async () => {
      const page = createLoginPage();
      const scraper = create(page as unknown as Page);

      const result = await scraper.scrape(CREDENTIALS);

      expect(result.success).toBe(false);
      expect(result.errorMessage).toContain('fetchPostWithinPage parse error');

      for (const secret of SECRET_VALUES) {
        expect(result.errorMessage).not.toContain(secret);
      }

      const requestedUrls = page.evaluate.mock.calls
        .map(([, urlOrRequest]) => (typeof urlOrRequest === 'string' ? urlOrRequest : urlOrRequest?.url))
        .filter((url): url is string => typeof url === 'string');
      expect(requestedUrls.some(url => url.includes('reqName=performLogonI'))).toBe(true);
    });
  });
}
