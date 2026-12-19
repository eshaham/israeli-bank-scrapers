import { type Page } from 'puppeteer';
import { openTransactionsPage } from './leumi';

const HOME_URL = 'https://hb2.bankleumi.co.il/eBanking/SO/SPA.aspx#/hpsummary';

/** A page whose search button shows up on the given attempt, or never. */
function createPage(opensOnAttempt: number | null, finalUrl = HOME_URL, failingNavigations = 0) {
  let attempts = 0;
  let navigations = 0;
  const page = {
    waitForSelector: jest.fn(() => {
      attempts += 1;
      return attempts === opensOnAttempt ? Promise.resolve() : Promise.reject(new Error('Waiting for selector failed'));
    }),
    reload: jest.fn(() => Promise.resolve(null)),
    url: () => finalUrl,
  };
  const scraper = {
    navigateTo: jest.fn(() => {
      navigations += 1;
      if (navigations <= failingNavigations) {
        // The attempt ends here, so it uses up its turn without waiting for the button.
        attempts += 1;
        return Promise.reject(new Error('net::ERR_CONNECTION_RESET'));
      }
      return Promise.resolve();
    }),
  };
  return { page, scraper, open: () => openTransactionsPage(scraper, page as unknown as Page) };
}

describe('openTransactionsPage', () => {
  test('does not reload when the page opens at once', async () => {
    const { page, scraper, open } = createPage(1);
    await open();
    expect(scraper.navigateTo).toHaveBeenCalledTimes(1);
    expect(page.reload).not.toHaveBeenCalled();
  });

  test('asks again and reloads when the app missed the change of address', async () => {
    const { page, scraper, open } = createPage(2);
    await open();
    expect(scraper.navigateTo).toHaveBeenCalledTimes(2);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  test('gives up after three attempts and says where the site stayed', async () => {
    const { scraper, open } = createPage(null);
    await expect(open()).rejects.toThrow('the site stayed on /eBanking/SO/SPA.aspx#/hpsummary');
    expect(scraper.navigateTo).toHaveBeenCalledTimes(3);
  });

  test('goes on when the right page is open without the button, as before', async () => {
    const { open } = createPage(
      null,
      'https://hb2.bankleumi.co.il/eBanking/SO/SPA.aspx#/ts/BusinessAccountTrx?WidgetPar=1',
    );
    await expect(open()).resolves.toBeUndefined();
  });

  test('retries when a navigation fails instead of giving up', async () => {
    const { page, scraper, open } = createPage(2, HOME_URL, 1);
    await open();
    expect(scraper.navigateTo).toHaveBeenCalledTimes(2);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  test('retries when a reload fails', async () => {
    const { page, scraper, open } = createPage(2);
    page.reload.mockImplementationOnce(() => Promise.reject(new Error('Navigation timeout')));
    await open();
    expect(scraper.navigateTo).toHaveBeenCalledTimes(3);
    expect(page.reload).toHaveBeenCalledTimes(2);
  });

  test('keeps the last error when every navigation fails', async () => {
    const { scraper, open } = createPage(null, HOME_URL, 3);
    const error = await open().catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('the site stayed on /eBanking/SO/SPA.aspx#/hpsummary');
    expect(((error as Error).cause as Error).message).toBe('net::ERR_CONNECTION_RESET');
    expect(scraper.navigateTo).toHaveBeenCalledTimes(3);
  });
});
