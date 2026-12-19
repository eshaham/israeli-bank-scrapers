import moment from 'moment-timezone';
import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { TimeoutError } from '../helpers/waiting';
import { BaseScraper } from './base-scraper';
import { ScraperErrorTypes } from './errors';
import {
  type ScraperCredentials,
  type ScraperLoginResult,
  type ScraperOptions,
  type ScraperScrapingResult,
} from './interface';

type TestCredentials = Extract<ScraperCredentials, { userCode: string }>;

class TestScraper extends BaseScraper<TestCredentials> {
  events: string[] = [];

  failInitialize = false;

  failLogin: 'none' | 'generic' | 'timeout' | 'named-timeout' = 'none';

  failFetch: 'none' | 'generic' | 'timeout' = 'none';

  failTerminate = false;

  constructor() {
    const options: ScraperOptions = {
      companyId: CompanyTypes.hapoalim,
      startDate: new Date('2024-01-01'),
    };
    super(options);
  }

  async initialize() {
    this.events.push('initialize');
    if (this.failInitialize) {
      throw new Error('initialize failed');
    }
    await super.initialize();
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/require-await
  protected async login(_credentials: TestCredentials): Promise<ScraperLoginResult> {
    this.events.push('login');
    if (this.failLogin === 'generic') {
      throw new Error('login failed');
    }
    if (this.failLogin === 'timeout') {
      throw new TimeoutError('login timed out');
    }
    if (this.failLogin === 'named-timeout') {
      const error = new Error('Navigation timeout of 30000 ms exceeded');
      error.name = 'TimeoutError';
      throw error;
    }
    return { success: true };
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  protected async fetchData(): Promise<ScraperScrapingResult> {
    this.events.push('fetch');
    if (this.failFetch === 'generic') {
      throw new Error('fetch failed');
    }
    if (this.failFetch === 'timeout') {
      throw new TimeoutError('fetch timed out');
    }
    return { success: true, accounts: [] };
  }

  protected async terminate(success: boolean) {
    this.events.push(`terminate:${success}`);
    if (this.failTerminate) {
      throw new Error('terminate failed');
    }
    await super.terminate(success);
  }
}

const credentials: TestCredentials = { userCode: 'user', password: 'password' };

function createScraperWithProgress() {
  const scraper = new TestScraper();
  const events: string[] = [];
  scraper.onProgress((_companyId, payload) => events.push(payload.type));
  scraper.events = events;
  return { scraper, events };
}

describe('BaseScraper.scrape lifecycle', () => {
  test('runs initialize, login, fetch and terminate in order', async () => {
    const { scraper, events } = createScraperWithProgress();

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({ success: true, accounts: [] });
    expect(events).toEqual([
      ScraperProgressTypes.StartScraping,
      'initialize',
      ScraperProgressTypes.Initializing,
      'login',
      'fetch',
      'terminate:true',
      ScraperProgressTypes.Terminating,
      ScraperProgressTypes.EndScraping,
    ]);
  });

  test('returns an error result, terminates and ends exactly once when initialize fails', async () => {
    const { scraper, events } = createScraperWithProgress();
    scraper.failInitialize = true;

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'initialize failed',
    });
    expect(events).toEqual([
      ScraperProgressTypes.StartScraping,
      'initialize',
      'terminate:false',
      ScraperProgressTypes.Terminating,
      ScraperProgressTypes.EndScraping,
    ]);
    expect(events.filter(event => event === String(ScraperProgressTypes.EndScraping))).toHaveLength(1);
  });

  test('maps a login failure and skips fetchData', async () => {
    const { scraper, events } = createScraperWithProgress();
    scraper.failLogin = 'generic';

    const result = await scraper.scrape(credentials);

    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.Generic);
    expect(events).not.toContain('fetch');
    expect(events).toContain('terminate:false');
  });

  test('maps a login timeout to TIMEOUT', async () => {
    const { scraper } = createScraperWithProgress();
    scraper.failLogin = 'timeout';

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'login timed out',
    });
  });

  test('maps a fetch timeout to TIMEOUT and terminates with failure', async () => {
    const { scraper, events } = createScraperWithProgress();
    scraper.failFetch = 'timeout';

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'fetch timed out',
    });
    expect(events).toContain('terminate:false');
  });

  test('maps a named TimeoutError (e.g. Puppeteer navigation timeout) to TIMEOUT', async () => {
    const { scraper } = createScraperWithProgress();
    scraper.failLogin = 'named-timeout';

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.Timeout,
      errorMessage: 'Navigation timeout of 30000 ms exceeded',
    });
  });

  test('keeps a successful result when terminate fails', async () => {
    const { scraper, events } = createScraperWithProgress();
    scraper.failTerminate = true;

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({ success: true, accounts: [] });
    expect(events.filter(event => event === String(ScraperProgressTypes.EndScraping))).toHaveLength(1);
  });

  test('keeps a failed login result when terminate also fails', async () => {
    const { scraper } = createScraperWithProgress();
    scraper.failLogin = 'generic';
    scraper.failTerminate = true;

    const result = await scraper.scrape(credentials);

    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.Generic);
    expect(result.errorMessage).toBe('login failed');
  });

  test('initialize does not mutate the host moment default timezone', async () => {
    moment.tz.setDefault('America/New_York');
    const before = moment().utcOffset();

    await new TestScraper().initialize();

    expect(moment().utcOffset()).toBe(before);
    moment.tz.setDefault();
  });

  test('onProgress returns an unsubscribe function', async () => {
    const scraper = new TestScraper();
    const events: string[] = [];
    const unsubscribe = scraper.onProgress((_companyId, payload) => events.push(payload.type));

    expect(typeof unsubscribe).toBe('function');
    await scraper.scrape(credentials);
    const eventCount = events.length;
    expect(eventCount).toBeGreaterThan(0);

    unsubscribe();
    await scraper.scrape(credentials);

    expect(events).toHaveLength(eventCount);
  });
});
