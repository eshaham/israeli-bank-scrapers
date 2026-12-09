/**
 * Max — scraping through a page the browser loaded itself (`ExternalPageOptions`).
 *
 * Why this exists: since December 7 2026 Max serves a Radware anti-bot challenge
 * (hCaptcha) instead of the login page whenever the page load is initiated by a
 * browser under automation control. The scraper then fails before any credentials
 * are submitted, with:
 *
 *   Waiting for selector `.personal-area > a.go-to-personal-area` failed
 *
 * See https://github.com/eshaham/israeli-bank-scrapers/issues/1238.
 *
 * Observed behaviour (tested December 9 2026):
 *   | Chrome launched by Puppeteer (headful, real Chrome, real profile) | challenged |
 *   | ...and navigated in-page via `location.href` instead of `goto`    | challenged |
 *   | Chrome launched normally, Puppeteer attached, then navigated      | challenged |
 *   | Chrome launched normally with the login url on its command line,  |            |
 *   | Puppeteer attached after it finished loading, no navigation       | works      |
 *
 * So it is not the navigation mechanism and not the browser fingerprint — it is
 * that the load came from a browser already under automation control. The fix is
 * to let the browser load the login page on its own and attach afterwards. Max's
 * scraper needs no navigation after login (it fetches within the page), so the
 * scraper works unchanged once it is handed that page.
 *
 * Nothing here is hidden or faked: it is a real browser with its normal identity.
 *
 * Run (no extra dependency needed — `tsx` is fetched on demand):
 *   MAX_USERNAME=... MAX_PASSWORD=... npx tsx examples/max-attached-page.ts
 *
 *   # check that the login page loads, without using credentials:
 *   PROBE_ONLY=1 npx tsx examples/max-attached-page.ts
 *
 * Env:
 *   MAX_USERNAME   (required, unless PROBE_ONLY) Max username
 *   MAX_PASSWORD   (required, unless PROBE_ONLY) Max password
 *   CHROME_PATH    (required) path to a real Chrome binary
 *   PROFILE_DIR    (required) a dedicated user-data-dir. Do NOT point this at your
 *                             everyday Chrome profile: it must not already be running,
 *                             and the scrape leaves a logged-in session behind.
 *   START_DATE     (optional) ISO date to scrape from (default: 30 days ago)
 *   DEBUG_PORT     (optional) devtools port (default 9222)
 *
 * Security: credentials are read from the environment only and are never logged.
 * The profile directory holds a logged-in Max session — treat it as a secret.
 *
 * Be a good citizen: the block escalates per-IP with repeated automated attempts.
 * Run this at a normal pace (for example once a day) and do not retry in a loop.
 * Use it only on your own account, and check Max's terms of use for automated access.
 *
 * External consumers: replace the `../src` import below with the package name,
 * e.g. `import { createScraper, CompanyTypes } from 'israeli-bank-scrapers';`
 */
import { spawn } from 'node:child_process';
import puppeteer, { type Page } from 'puppeteer';
import { CompanyTypes, createScraper } from '../src';

const LOGIN_URL = 'https://www.max.co.il/login';
const READY_SELECTOR = '.personal-area > a.go-to-personal-area';
const PORT = Number(process.env.DEBUG_PORT || 9222);

const log = (...args: unknown[]) => console.error('[max]', ...args);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

async function waitForDebugPort(timeoutMs = 30000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) return;
    } catch {
      // chrome is not listening yet
    }
    await sleep(500);
  }
  throw new Error('Chrome did not start');
}

interface DevToolsTarget {
  type: string;
  url: string;
  title: string;
}

/**
 * Wait over plain HTTP until the browser has finished loading the real login page.
 * No automation session is opened here — attaching early is itself a page load that
 * the browser has not completed on its own, which is what we are avoiding.
 */
async function waitForLoadedLoginTab(): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const targets: DevToolsTarget[] = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const tab = targets.find(target => target.type === 'page');

    if (tab && /radware|botmanager|ssk=/i.test(tab.url)) {
      throw new Error(`Max served the anti-bot page (${tab.title}). Stop here and retry later — do not loop.`);
    }
    // The title stays the bare host until the page's own document has rendered.
    if (tab?.url.startsWith(LOGIN_URL) && tab.title && !/^(about:blank|www\.max\.co\.il)$/.test(tab.title)) {
      return;
    }
    await sleep(1000);
  }
  throw new Error('Login page did not finish loading');
}

async function main(): Promise<void> {
  const chromePath = requireEnv('CHROME_PATH');
  const profileDir = requireEnv('PROFILE_DIR');
  const probeOnly = !!process.env.PROBE_ONLY;

  // 1. The browser loads the login page itself — the url is on its command line,
  //    so the navigation is not initiated by automation.
  const chrome = spawn(
    chromePath,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1366,768',
      LOGIN_URL,
    ],
    { stdio: 'ignore' },
  );

  try {
    await waitForDebugPort();
    await waitForLoadedLoginTab();
    // Let the page's own scripts settle before an automation session touches it.
    await sleep(3000);

    // 2. Attach only now, once the page is fully loaded.
    const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
    const page = (await browser.pages()).find((candidate: Page) => candidate.url().startsWith(LOGIN_URL));
    if (!page) throw new Error('Login tab not found');
    // Max's login SPA can take a while to hydrate — its bot-manager requests are
    // sometimes throttled (observed as 403s on /atmapi/*), which delays rendering
    // without failing the page outright. Allow well past the default before giving up.
    const readyTimeoutMs = Number(process.env.READY_TIMEOUT_MS || 45000);
    try {
      await page.waitForSelector(READY_SELECTOR, { timeout: readyTimeoutMs });
    } catch {
      const title = await page.title().catch(() => '?');
      throw new Error(
        `login form did not render within ${readyTimeoutMs}ms (url: ${page.url()}, title: ${title}). ` +
          'If Max is serving its anti-bot challenge, stop and retry later rather than looping.',
      );
    }
    log('login page ready');

    if (probeOnly) {
      log('PROBE OK: login page reached, nothing submitted');
      await browser.disconnect();
      return;
    }

    // 3. Hand that page to the scraper. It will neither navigate nor close it.
    const scraper = createScraper({
      companyId: CompanyTypes.max,
      startDate: new Date(process.env.START_DATE || Date.now() - 30 * 24 * 60 * 60 * 1000),
      page,
    });
    scraper.onProgress((_companyId, { type }) => log('progress:', type));

    const result = await scraper.scrape({
      username: requireEnv('MAX_USERNAME'),
      password: requireEnv('MAX_PASSWORD'),
    });

    if (!result.success) {
      throw new Error(`scrape failed: ${result.errorType} ${result.errorMessage || ''}`);
    }
    for (const account of result.accounts || []) {
      log(`card ${account.accountNumber}: ${account.txns.length} transactions`);
    }
    await browser.disconnect();
  } finally {
    chrome.kill();
  }
}

main().catch((error: Error) => {
  log('ERROR:', error.message);
  process.exit(1);
});
