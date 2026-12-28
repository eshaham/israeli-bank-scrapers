/* eslint-disable @typescript-eslint/unbound-method */
jest.mock('puppeteer', () => ({
  __esModule: true,
  default: {
    launch: jest.fn(),
  },
}));

import puppeteer from 'puppeteer';
import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { BaseScraperWithBrowser } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { type ScraperCredentials } from './interface';

const launchMock = puppeteer.launch as jest.Mock;

type Credentials = Extract<ScraperCredentials, { userCode: string }>;

const credentials: Credentials = { userCode: 'user', password: 'password' };

function createPage() {
  return {
    setCacheEnabled: jest.fn().mockResolvedValue(undefined),
    setDefaultTimeout: jest.fn(),
    setViewport: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
    screenshot: jest.fn().mockResolvedValue(undefined),
  };
}

function createBrowser(page = createPage()) {
  return {
    newPage: jest.fn().mockResolvedValue(page),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

function createOptions(overrides: Record<string, unknown> = {}) {
  return {
    companyId: CompanyTypes.hapoalim,
    startDate: new Date('2024-01-01'),
    showBrowser: false,
    ...overrides,
  } as any;
}

describe('BaseScraperWithBrowser lifecycle', () => {
  beforeEach(() => {
    launchMock.mockReset();
  });

  test('emits Initializing once and closes page and browser on terminate', async () => {
    const page = createPage();
    const browser = createBrowser(page);
    launchMock.mockResolvedValue(browser);
    const scraper = new BaseScraperWithBrowser<Credentials>(createOptions());
    const progress: ScraperProgressTypes[] = [];
    scraper.onProgress((_companyId, payload) => progress.push(payload.type));

    await scraper.initialize();

    expect(progress.filter(type => type === ScraperProgressTypes.Initializing)).toHaveLength(1);
    expect(launchMock).toHaveBeenCalledWith(expect.objectContaining({ ignoreDefaultArgs: ['--enable-automation'] }));
    expect(page.setCacheEnabled).toHaveBeenCalledWith(false);
    expect(page.setViewport).toHaveBeenCalledWith({ width: 1024, height: 768 });
    expect(page.on).toHaveBeenCalledWith('requestfailed', expect.any(Function));

    await scraper.terminate(true);

    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('closes the page and browser when preparePage fails', async () => {
    const page = createPage();
    const browser = createBrowser(page);
    launchMock.mockResolvedValue(browser);
    const scraper = new BaseScraperWithBrowser<Credentials>(
      createOptions({
        storeFailureScreenShotPath: 'failure.png',
        preparePage: jest.fn().mockRejectedValue(new Error('preparePage failed')),
      }),
    );

    const result = await scraper.scrape(credentials);

    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.Generic);
    expect(result.errorMessage).toBe('preparePage failed');
    expect(page.screenshot).toHaveBeenCalledTimes(1);
    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('closes the browser when prepareBrowser fails before a page is created', async () => {
    const browser = createBrowser();
    launchMock.mockResolvedValue(browser);
    const scraper = new BaseScraperWithBrowser<Credentials>(
      createOptions({
        prepareBrowser: jest.fn().mockRejectedValue(new Error('prepareBrowser failed')),
      }),
    );

    const result = await scraper.scrape(credentials);

    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.Generic);
    expect(result.errorMessage).toBe('prepareBrowser failed');
    expect(browser.newPage).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('closes the page when a page operation during initialization fails', async () => {
    const page = createPage();
    page.setCacheEnabled.mockRejectedValue(new Error('cache failed'));
    const browser = createBrowser(page);
    launchMock.mockResolvedValue(browser);
    const scraper = new BaseScraperWithBrowser<Credentials>(createOptions());

    const result = await scraper.scrape(credentials);

    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.Generic);
    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('stores a screenshot without masking a login failure when the screenshot fails', async () => {
    const page = createPage();
    page.screenshot.mockRejectedValue(new Error('screenshot failed'));
    const browser = createBrowser(page);
    launchMock.mockResolvedValue(browser);

    class LoginFailureScraper extends BaseScraperWithBrowser<Credentials> {
      login(): Promise<{ success: false; errorType: ScraperErrorTypes; errorMessage: string }> {
        return Promise.resolve({
          success: false,
          errorType: ScraperErrorTypes.InvalidPassword,
          errorMessage: 'invalid password',
        });
      }
    }

    const scraper = new LoginFailureScraper(createOptions({ storeFailureScreenShotPath: 'failure.png' }));

    const result = await scraper.scrape(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.InvalidPassword,
      errorMessage: 'invalid password',
    });
    expect(page.screenshot).toHaveBeenCalledTimes(1);
    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('does not take a screenshot when no page was initialized', async () => {
    const scraper = new BaseScraperWithBrowser<Credentials>(
      createOptions({ storeFailureScreenShotPath: 'failure.png' }),
    );

    await expect(scraper.terminate(false)).resolves.toBeUndefined();
  });

  test('continues cleanup when the page close fails', async () => {
    const page = createPage();
    page.close.mockRejectedValue(new Error('page close failed'));
    const browser = createBrowser(page);
    launchMock.mockResolvedValue(browser);
    const scraper = new BaseScraperWithBrowser<Credentials>(createOptions());

    await scraper.initialize();

    await expect(scraper.terminate(true)).resolves.toBeUndefined();
    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  test('does not close an external browser when skipCloseBrowser is true', async () => {
    const page = createPage();
    const browser = createBrowser(page);
    const scraper = new BaseScraperWithBrowser<Credentials>(createOptions({ browser, skipCloseBrowser: true }));

    await scraper.initialize();
    await scraper.terminate(true);

    expect(page.close).toHaveBeenCalledTimes(1);
    expect(browser.close).not.toHaveBeenCalled();
  });
});
