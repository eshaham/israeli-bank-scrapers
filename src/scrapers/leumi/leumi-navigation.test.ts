import { type Page } from 'puppeteer';
import { openTransactionsPage } from './leumi';

const HOME_URL = 'https://hb2.bankleumi.co.il/eBanking/SO/SPA.aspx#/hpsummary';

/** A page whose search button shows up on the given attempt, or never. */
function createPage(opensOnAttempt: number | null, finalUrl = HOME_URL) {
  let attempts = 0;
  const page = {
    waitForSelector: jest.fn(() => {
      attempts += 1;
      return attempts === opensOnAttempt ? Promise.resolve() : Promise.reject(new Error('Waiting for selector failed'));
    }),
    reload: jest.fn(() => Promise.resolve(null)),
    url: () => finalUrl,
  };
  const scraper = { navigateTo: jest.fn(() => Promise.resolve()) };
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
});
