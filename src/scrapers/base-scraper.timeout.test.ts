import { CompanyTypes } from '../definitions';
import { TimeoutError } from '../helpers/waiting';
import { BaseScraper } from './base-scraper';
import { ScraperErrorTypes } from './errors';
import { type ScraperCredentials, type ScraperLoginResult, type ScraperScrapingResult } from './interface';

type TestCredentials = Extract<ScraperCredentials, { userCode: string }>;

function namedTimeoutError(message: string): Error {
  const error = new Error(message);
  error.name = 'TimeoutError';
  return error;
}

class FailingScraper extends BaseScraper<TestCredentials> {
  constructor(
    private readonly loginError: Error | null,
    private readonly fetchError?: Error,
    private readonly lifecycle: { initializeError?: Error; terminateError?: Error } = {},
  ) {
    super({ companyId: CompanyTypes.hapoalim, startDate: new Date('2024-01-01') });
  }

  initialize(): Promise<void> {
    if (this.lifecycle.initializeError) {
      return Promise.reject(this.lifecycle.initializeError);
    }
    return super.initialize();
  }

  protected login(): Promise<ScraperLoginResult> {
    return this.loginError ? Promise.reject(this.loginError) : Promise.resolve({ success: true });
  }

  protected fetchData(): Promise<ScraperScrapingResult> {
    return this.fetchError ? Promise.reject(this.fetchError) : Promise.resolve({ success: true, accounts: [] });
  }

  protected terminate(success: boolean): Promise<void> {
    if (this.lifecycle.terminateError) {
      return Promise.reject(this.lifecycle.terminateError);
    }
    return super.terminate(success);
  }
}

const credentials: TestCredentials = { userCode: 'user', password: 'password' };

describe('BaseScraper timeout classification', () => {
  test('maps a custom TimeoutError from login to TIMEOUT', async () => {
    const result = await new FailingScraper(new TimeoutError('login timed out')).scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'login timed out',
    });
  });

  test('maps a named TimeoutError (e.g. Puppeteer) from login to TIMEOUT', async () => {
    const result = await new FailingScraper(namedTimeoutError('Navigation timeout of 30000 ms exceeded')).scrape(
      credentials,
    );

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'Navigation timeout of 30000 ms exceeded',
    });
  });

  test('maps a named TimeoutError from fetchData to TIMEOUT', async () => {
    const result = await new FailingScraper(null, namedTimeoutError('Waiting for selector failed')).scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'Waiting for selector failed',
    });
  });

  test('keeps non-timeout failures as GENERIC', async () => {
    const result = await new FailingScraper(new Error('boom')).scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'boom',
    });
  });

  test('maps initialization failures to an error result instead of rejecting', async () => {
    const scraper = new FailingScraper(null, undefined, {
      initializeError: new Error('browser launch failed'),
    });

    await expect(scraper.scrape(credentials)).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'browser launch failed',
    });
  });

  test('does not replace the scrape result when cleanup fails', async () => {
    const scraper = new FailingScraper(null, undefined, {
      terminateError: new Error('browser close failed'),
    });

    await expect(scraper.scrape(credentials)).resolves.toEqual({
      success: true,
      accounts: [],
    });
  });
});
