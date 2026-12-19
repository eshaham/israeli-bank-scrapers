import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { type ScraperCredentials, type ScraperLoginResult } from './interface';
import { BaseScraperWithBrowser } from './base-scraper-with-browser';

type TestCredentials = Extract<ScraperCredentials, { userCode: string }>;

class ProgressScraper extends BaseScraperWithBrowser<TestCredentials> {
  progress: ScraperProgressTypes[] = [];

  protected emitProgress(type: ScraperProgressTypes): void {
    this.progress.push(type);
    super.emitProgress(type);
  }

  login(): Promise<ScraperLoginResult> {
    this.emitProgress(ScraperProgressTypes.LoggingIn);
    this.emitProgress(ScraperProgressTypes.LoginSuccess);
    return Promise.resolve({ success: true });
  }

  protected fetchData() {
    return Promise.resolve({ success: true as const, accounts: [] });
  }
}

const credentials: TestCredentials = { userCode: 'user', password: 'password' };

function createScraper() {
  const page = {
    setCacheEnabled: jest.fn().mockResolvedValue(undefined),
    setViewport: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const browser = {
    newPage: jest.fn().mockResolvedValue(page),
    close: jest.fn().mockResolvedValue(undefined),
  };

  return new ProgressScraper({
    companyId: CompanyTypes.hapoalim,
    startDate: new Date('2026-01-01T00:00:00Z'),
    browser: browser as any,
    skipCloseBrowser: true,
  });
}

describe('BaseScraperWithBrowser progress events', () => {
  test('emits Initializing exactly once per scrape', async () => {
    const scraper = createScraper();

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({ success: true, accounts: [] });
    expect(scraper.progress.filter(type => type === ScraperProgressTypes.Initializing)).toHaveLength(1);
    expect(scraper.progress).toEqual([
      ScraperProgressTypes.StartScraping,
      ScraperProgressTypes.Initializing,
      ScraperProgressTypes.LoggingIn,
      ScraperProgressTypes.LoginSuccess,
      ScraperProgressTypes.Terminating,
      ScraperProgressTypes.EndScraping,
    ]);
  });
});
