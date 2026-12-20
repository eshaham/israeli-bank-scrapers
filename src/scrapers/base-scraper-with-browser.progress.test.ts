import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { type ScraperCredentials, type ScraperLoginResult } from './interface';
import { BaseScraperWithBrowser, LoginResults } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';

type TestCredentials = Extract<ScraperCredentials, { userCode: string }>;

class ProgressScraper extends BaseScraperWithBrowser<TestCredentials> {
  progress: ScraperProgressTypes[] = [];

  failFetch = false;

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
    if (this.failFetch) {
      return Promise.reject(new Error('fetch failed'));
    }
    return Promise.resolve({ success: true as const, accounts: [] });
  }
}

class PlainScraper extends BaseScraperWithBrowser<TestCredentials> {
  protected fetchData() {
    return Promise.resolve({ success: true as const, accounts: [] });
  }
}

const credentials: TestCredentials = { userCode: 'user', password: 'password' };

function createScraper(
  options: {
    screenshotError?: Error;
    storeFailureScreenShotPath?: string;
    cacheError?: Error;
    useBrowserContext?: boolean;
    defaultTimeout?: number;
  } = {},
) {
  const page = {
    setCacheEnabled: options.cacheError
      ? jest.fn().mockRejectedValue(options.cacheError)
      : jest.fn().mockResolvedValue(undefined),
    setViewport: jest.fn().mockResolvedValue(undefined),
    setDefaultTimeout: jest.fn(),
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
    screenshot: options.screenshotError
      ? jest.fn().mockRejectedValue(options.screenshotError)
      : jest.fn().mockResolvedValue(undefined),
    goto: jest.fn().mockResolvedValue({ ok: () => true, status: () => 200 }),
  };
  const browser = {
    newPage: jest.fn().mockResolvedValue(page),
    close: jest.fn().mockResolvedValue(undefined),
  };

  const scraper = new ProgressScraper({
    companyId: CompanyTypes.hapoalim,
    startDate: new Date('2026-01-01T00:00:00Z'),
    ...(options.useBrowserContext
      ? { browserContext: browser as any }
      : { browser: browser as any, skipCloseBrowser: true }),
    storeFailureScreenShotPath: options.storeFailureScreenShotPath,
    defaultTimeout: options.defaultTimeout,
  });

  return { scraper, page };
}

describe('BaseScraperWithBrowser progress events', () => {
  test('emits Initializing exactly once per scrape', async () => {
    const { scraper } = createScraper();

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

  test('still cleans up the browser when the failure screenshot fails', async () => {
    const { scraper, page } = createScraper({
      screenshotError: new Error('screenshot failed'),
      storeFailureScreenShotPath: 'failure.png',
    });
    scraper.failFetch = true;

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'fetch failed',
    });
    expect(page.screenshot).toHaveBeenCalledWith({ path: 'failure.png', fullPage: true });
    expect(page.close).toHaveBeenCalledTimes(1);
  });

  test('registers page cleanup before page setup fails', async () => {
    const { scraper, page } = createScraper({
      cacheError: new Error('setCacheEnabled failed'),
      useBrowserContext: true,
    });

    await expect(scraper.initialize()).rejects.toThrow('setCacheEnabled failed');
    await scraper.terminate(false);

    expect(page.close).toHaveBeenCalledTimes(1);
  });

  test('retries navigation when goto throws a network error', async () => {
    const { scraper, page } = createScraper();
    await scraper.initialize();
    page.goto
      .mockRejectedValueOnce(new Error('net::ERR_TIMED_OUT'))
      .mockResolvedValueOnce({ ok: () => true, status: () => 200 });

    await expect(scraper.navigateTo('https://example.test', 'load', 1)).resolves.toBeUndefined();
    expect(page.goto).toHaveBeenCalledTimes(2);
  });

  test('rethrows the navigation error after retries are exhausted', async () => {
    const { scraper, page } = createScraper();
    await scraper.initialize();
    page.goto.mockRejectedValue(new Error('net::ERR_NAME_NOT_RESOLVED'));

    await expect(scraper.navigateTo('https://example.test', 'load', 0)).rejects.toThrow('net::ERR_NAME_NOT_RESOLVED');
  });

  test('applies defaultTimeout even when set to 0', async () => {
    const { scraper, page } = createScraper({ defaultTimeout: 0 });

    await scraper.initialize();

    expect(page.setDefaultTimeout).toHaveBeenCalledWith(0);
  });

  test('includes an errorMessage when credentials are missing', async () => {
    const scraper = new PlainScraper({
      companyId: CompanyTypes.hapoalim,
      startDate: new Date('2026-01-01T00:00:00Z'),
    });

    await expect(scraper.login(undefined as any)).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.General,
      errorMessage: 'Missing credentials or browser page',
    });
  });

  test('includes an errorMessage when a password change is required', () => {
    const scraper = new PlainScraper({
      companyId: CompanyTypes.hapoalim,
      startDate: new Date('2026-01-01T00:00:00Z'),
    });

    expect((scraper as any).handleLoginResult(LoginResults.ChangePassword)).toEqual({
      success: false,
      errorType: ScraperErrorTypes.ChangePassword,
      errorMessage: 'Password change is required',
    });
  });
});
