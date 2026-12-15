/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/unbound-method -- async fakes mirror puppeteer signatures */
import { type Page } from 'puppeteer';
import BeinleumiScraper from './beinleumi';
import { BaseScraperWithBrowser } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { OtpRetrieverMissingError, completeOtp, isOtpRequested } from './beinleumi-otp';

jest.mock('../helpers/waiting', () => ({ sleep: jest.fn(async () => undefined) }));
jest.mock('../helpers/debug', () => ({ getDebug: () => jest.fn() }));

// Fake codes only: nothing here comes from a real account.
type Outcome = 'accepted' | 'wrong';

/**
 * A minimal in-memory stand-in for the bank's code screen. Each click on the submit button
 * resolves the code that was typed to the next scripted outcome.
 */
function createFakePage(outcomes: Outcome[], { startWithSendButton = false } = {}) {
  const visible = new Set<string>(startWithSendButton ? ['#sendSms'] : ['#codeinput']);
  const typed: string[] = [];
  const listeners = new Set<(frame: unknown) => void>();
  const mainFrame = {};
  const input = { isConnected: true };
  let clicks = 0;

  const element = (selector: string) => ({
    offsetParent: visible.has(selector) ? {} : null,
    getClientRects: () => (visible.has(selector) ? [{}] : []),
    click: () => {
      if (selector === '#sendSms') {
        visible.delete('#sendSms');
        visible.add('#codeinput');
      }
      if (selector === '.otpSubmitButton') {
        const outcome = outcomes[clicks];
        clicks += 1;
        if (outcome === 'accepted') {
          listeners.forEach(listener => listener(mainFrame));
        } else {
          input.isConnected = false; // the bank redraws the form with an error
          visible.add('#wrongCode');
        }
      }
    },
    value: '',
  });

  const page = {
    $: jest.fn(async (selector: string) => {
      if (selector === '#codeinput') return { evaluate: async (fn: (el: unknown) => unknown) => fn(input) };
      return null;
    }),
    $$: jest.fn(async () => []),
    $eval: jest.fn(async (selector: string, fn: (el: unknown) => unknown) => {
      const known = ['#sendSms', '#codeinput', '#wrongCode', '.otpSubmitButton'];
      if (!known.includes(selector)) throw new Error('no such element');
      return fn(element(selector));
    }),
    type: jest.fn(async (_selector: string, text: string) => {
      typed.push(text);
      // after a rejected attempt the new form is a fresh, connected input without the old error
      visible.delete('#wrongCode');
    }),
    waitForSelector: jest.fn(async () => undefined),
    mainFrame: () => mainFrame,
    on: (_event: string, listener: (frame: unknown) => void) => listeners.add(listener),
    off: (_event: string, listener: (frame: unknown) => void) => listeners.delete(listener),
  };
  return { page: page as unknown as Page, typed, getClicks: () => clicks };
}

describe('Beinleumi completeOtp', () => {
  test('throws OtpRetrieverMissingError when no retriever is given', async () => {
    const { page } = createFakePage([]);
    await expect(completeOtp(page, {})).rejects.toBeInstanceOf(OtpRetrieverMissingError);
  });

  test('submits the code once when the bank accepts it', async () => {
    const { page, typed, getClicks } = createFakePage(['accepted']);
    const retriever = jest.fn(async () => '123456');
    await completeOtp(page, { otpCodeRetriever: retriever });
    expect(retriever).toHaveBeenCalledTimes(1);
    expect(typed).toEqual(['123456']);
    expect(getClicks()).toBe(1);
  });

  test('sanitizes the code to digits only', async () => {
    const { page, typed } = createFakePage(['accepted']);
    await completeOtp(page, { otpCodeRetriever: async () => ' 12-34 56 ' });
    expect(typed).toEqual(['123456']);
  });

  test('presses send first when the phone selection screen is shown', async () => {
    const { page } = createFakePage(['accepted'], { startWithSendButton: true });
    await completeOtp(page, { otpCodeRetriever: async () => '111111' });
    expect(page.waitForSelector).toHaveBeenCalledWith('#codeinput', expect.objectContaining({ visible: true }));
  });

  test('asks for a new code after a wrong one, then succeeds', async () => {
    const { page, typed } = createFakePage(['wrong', 'accepted']);
    const retriever = jest.fn().mockResolvedValueOnce('000000').mockResolvedValueOnce('111111');
    await completeOtp(page, { otpCodeRetriever: retriever });
    expect(retriever).toHaveBeenCalledTimes(2);
    expect(typed).toEqual(['000000', '111111']);
  });

  test('gives up after 3 wrong codes, without leaking any code in the error', async () => {
    const { page, getClicks } = createFakePage(['wrong', 'wrong', 'wrong']);
    const codes = ['424242', '535353', '646464'];
    let i = 0;
    const error = await completeOtp(page, { otpCodeRetriever: async () => codes[i++] }).catch(e => e as Error);
    expect(error).toBeInstanceOf(Error);
    expect(getClicks()).toBe(3);
    codes.forEach(code => expect((error as Error).message).not.toContain(code));
  });

  test('never passes the code to the debug logger', async () => {
    jest.resetModules();
    const debugFn = jest.fn();
    jest.doMock('../helpers/debug', () => ({ getDebug: () => debugFn }));
    jest.doMock('../helpers/waiting', () => ({ sleep: jest.fn(async () => undefined) }));
    const fresh = await import('./beinleumi-otp');
    const { page } = createFakePage(['wrong', 'accepted']);
    const codes = ['918273', '645546'];
    let i = 0;
    await fresh.completeOtp(page, { otpCodeRetriever: async () => codes[i++] });
    const logged = JSON.stringify(debugFn.mock.calls);
    codes.forEach(code => expect(logged).not.toContain(code));
  });
});

describe('Beinleumi isOtpRequested', () => {
  test('true on the code screen, false otherwise', async () => {
    expect(await isOtpRequested(createFakePage([]).page)).toBe(true);
    const none = createFakePage([]);
    (none.page.$eval as jest.Mock).mockRejectedValue(new Error('no such element'));
    expect(await isOtpRequested(none.page)).toBe(false);
  });
});

describe('Beinleumi login error mapping', () => {
  afterEach(() => jest.restoreAllMocks());

  test('maps OtpRetrieverMissingError to TWO_FACTOR_RETRIEVER_MISSING', async () => {
    jest.spyOn(BaseScraperWithBrowser.prototype, 'login').mockRejectedValue(new OtpRetrieverMissingError());
    const scraper = new BeinleumiScraper({ companyId: 'beinleumi' as never, startDate: new Date() });
    const result = await scraper.login({ username: 'user', password: 'pass' });
    expect(result.success).toBe(false);
    expect(result.errorType).toBe(ScraperErrorTypes.TwoFactorRetrieverMissing);
  });

  test('rethrows other errors', async () => {
    jest.spyOn(BaseScraperWithBrowser.prototype, 'login').mockRejectedValue(new Error('boom'));
    const scraper = new BeinleumiScraper({ companyId: 'beinleumi' as never, startDate: new Date() });
    await expect(scraper.login({ username: 'user', password: 'pass' })).rejects.toThrow('boom');
  });
});
