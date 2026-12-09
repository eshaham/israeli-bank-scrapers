import http from 'http';
import type { AddressInfo } from 'net';
import puppeteer, { type Browser, type Page } from 'puppeteer';
import { BaseScraperWithBrowser, LoginResults, type LoginOptions } from './base-scraper-with-browser';
import { type ScraperOptions } from './interface';

/**
 * End-to-end cover for `ExternalPageOptions` (issue #1238) against a real browser and a
 * real page — the mock-based tests cannot show that the scraper leaves the page alone.
 *
 * The point of the option is that the page is loaded by the browser itself and the
 * library never re-navigates it, because that re-navigation is what Max's anti-bot
 * check reacts to. So the assertion that matters is "zero main-frame navigations after
 * we attach", which only a real page can report.
 *
 * No provider is involved: a local server stands in for the login page.
 */

const LOGIN_HTML = `<!doctype html>
<html><body>
  <div class="personal-area"><a class="go-to-personal-area" href="#">personal area</a></div>
  <form><input id="user-name" /><input id="password" type="password" /></form>
  <button id="submit">submit</button>
</body></html>`;

class TestScraper extends BaseScraperWithBrowser<{ username: string; password: string }> {
  public constructor(
    options: ScraperOptions,
    private readonly loginUrl: string,
  ) {
    super(options);
  }

  getLoginOptions(credentials: { username: string; password: string }): LoginOptions {
    return {
      loginUrl: this.loginUrl,
      fields: [
        { selector: '#user-name', value: credentials.username },
        { selector: '#password', value: credentials.password },
      ],
      submitButtonSelector: '#submit',
      checkReadiness: async () => {
        await this.page.waitForSelector('.personal-area > a.go-to-personal-area');
      },
      // Stand in for the provider's post-submit handling; without this the base class
      // would wait for a navigation that this static page never performs.
      postAction: () => Promise.resolve(),
      possibleResults: { [LoginResults.Success]: [() => Promise.resolve(true)] },
    };
  }
}

describe('ExternalPageOptions against a real browser', () => {
  let server: http.Server;
  let browser: Browser;
  let loginUrl: string;

  beforeAll(async () => {
    jest.setTimeout(60000);
    server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(LOGIN_HTML);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    loginUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/login`;
    browser = await puppeteer.launch({ headless: true });
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>(resolve => server?.close(() => resolve()));
  });

  /** Mimics the caller: the browser loads the login page before the scraper is involved. */
  async function openLoadedPage(): Promise<Page> {
    const page = await browser.newPage();
    await page.goto(loginUrl, { waitUntil: 'load' });
    return page;
  }

  function buildScraper(page: Page) {
    return new TestScraper({ companyId: 'test', startDate: new Date(), page } as unknown as ScraperOptions, loginUrl);
  }

  test('logs in through the provided page without ever navigating it', async () => {
    const page = await openLoadedPage();
    let mainFrameNavigations = 0;
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) mainFrameNavigations += 1;
    });

    const scraper = buildScraper(page);
    await scraper.initialize();
    const result = await scraper.login({ username: 'a-user', password: 'a-password' });

    expect(result.success).toBe(true);
    // The whole point of the option: the library must not re-load the page.
    expect(mainFrameNavigations).toBe(0);
    // ...while still genuinely driving the login form on that same page.
    expect(await page.$eval('#user-name', el => (el as HTMLInputElement).value)).toBe('a-user');
    expect(await page.$eval('#password', el => (el as HTMLInputElement).value)).toBe('a-password');

    await scraper.terminate(true);
    await page.close();
  }, 60000);

  test('still navigates a provided page that is somewhere else', async () => {
    // The skip is conditional on already being on the login url, so a page handed over
    // on the wrong url must still be brought to the login page rather than silently
    // scraped from wherever it happens to be.
    const page = await browser.newPage();
    // Deliberately not under the login url, so the "already there" skip cannot apply.
    await page.goto(loginUrl.replace('/login', '/elsewhere'), { waitUntil: 'load' });

    const scraper = buildScraper(page);
    await scraper.initialize();
    await scraper.navigateTo(loginUrl);

    expect(page.url()).toBe(loginUrl);
    await page.close();
  }, 60000);

  test('leaves the provided page open after terminate, since the caller owns it', async () => {
    const page = await openLoadedPage();
    const scraper = buildScraper(page);

    await scraper.initialize();
    await scraper.terminate(true);

    expect(page.isClosed()).toBe(false);
    // The browser is the caller's too, so it must survive for further use.
    expect(browser.connected).toBe(true);
    await page.close();
  }, 60000);

  test('a page the library opened itself is still closed on terminate', async () => {
    // Regression guard: the new branch must not change the default lifecycle.
    const scraper = new TestScraper(
      { companyId: 'test', startDate: new Date(), browser, skipCloseBrowser: true } as unknown as ScraperOptions,
      loginUrl,
    );

    await scraper.initialize();
    const page: Page = (scraper as any).page;
    expect(page.isClosed()).toBe(false);

    await scraper.terminate(true);

    expect(page.isClosed()).toBe(true);
    expect(browser.connected).toBe(true);
  }, 60000);
});
