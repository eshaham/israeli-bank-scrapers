import { CompanyTypes } from '../definitions';
import { type ScraperCredentials, type ScraperOptions } from './interface';
import { BaseScraperWithBrowser } from './base-scraper-with-browser';

jest.mock('puppeteer', () => ({
  __esModule: true,
  default: { launch: jest.fn() },
}));

const launchMock = jest.requireMock('puppeteer').default.launch as jest.Mock;

function createFakePage() {
  return {
    setCacheEnabled: jest.fn().mockResolvedValue(undefined),
    setDefaultTimeout: jest.fn(),
    setViewport: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

function createFakeBrowser(page: ReturnType<typeof createFakePage>) {
  return {
    newPage: jest.fn().mockResolvedValue(page),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

function createOptions(overrides: Partial<ScraperOptions> = {}): ScraperOptions {
  return {
    companyId: CompanyTypes.hapoalim,
    startDate: new Date(),
    ...overrides,
  };
}

describe('BaseScraperWithBrowser launch options', () => {
  beforeEach(() => {
    launchMock.mockReset();
  });

  test('passes custom args to puppeteer.launch', async () => {
    const page = createFakePage();
    const browser = createFakeBrowser(page);
    launchMock.mockResolvedValue(browser);

    const scraper = new BaseScraperWithBrowser<ScraperCredentials>(
      createOptions({ showBrowser: false, args: ['--no-sandbox', '--disable-gpu'] }),
    );

    await scraper.initialize();

    expect(launchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        headless: true,
        args: ['--no-sandbox', '--disable-gpu'],
      }),
    );

    await scraper.terminate(true);

    expect(page.close).toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled();
  });

  test('launches a headful browser without custom args when requested', async () => {
    const page = createFakePage();
    launchMock.mockResolvedValue(createFakeBrowser(page));

    const scraper = new BaseScraperWithBrowser<ScraperCredentials>(createOptions({ showBrowser: true }));

    await scraper.initialize();

    expect(launchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        headless: false,
        args: undefined,
      }),
    );

    await scraper.terminate(true);
  });
});
