/* eslint-disable @typescript-eslint/require-await -- async fakes mirror puppeteer signatures */
import { type Frame, type Page } from 'puppeteer';
import VisaCalScraper, { createLoginFields, isQuickLogin } from './visa-cal';

jest.mock('../helpers/waiting', () => ({
  ...jest.requireActual('../helpers/waiting'),
  sleep: jest.fn(async () => undefined),
}));
jest.mock('../helpers/elements-interactions', () => ({
  ...jest.requireActual('../helpers/elements-interactions'),
  waitUntilElementFound: jest.fn(async () => undefined),
}));
const mockDebug = jest.fn();
// lazy wrapper: the module under test calls getDebug() while it is being imported
jest.mock('../helpers/debug', () => ({
  getDebug:
    () =>
    (...args: unknown[]) =>
      mockDebug(...args),
}));

// Fake values only: nothing here comes from a real account.
const quick = (otpCodeRetriever: () => Promise<string>) => ({ id: '000000000', last4Digits: '0000', otpCodeRetriever });

type Outcome = 'accepted' | 'wrong' | 'nobutton';

/** In-memory stand-in for the Cal login frame; each submit click consumes the next outcome. */
function createFakes(outcomes: Outcome[]) {
  let url = 'https://example.test/home';
  let errorVisible = false;
  let detached = false;
  let submits = 0;
  const typed: string[] = [];

  const frame = {
    $eval: jest.fn(async (selector: string, fn: (el: unknown) => unknown) => {
      if (selector === 'button[type="submit"]') throw new Error('no submit button');
      return fn({ value: '' });
    }),
    type: jest.fn(async (_selector: string, text: string) => {
      typed.push(text);
      errorVisible = false;
    }),
    // clickButtonByText passes a regexp source; hasVisibleError passes nothing
    evaluate: jest.fn(async (_fn: unknown, source?: string) => {
      if (source === undefined) return errorVisible;
      const outcome = outcomes[submits];
      if (outcome === 'nobutton') return false;
      submits += 1;
      if (outcome === 'accepted') {
        url = 'https://example.test/dashboard';
        detached = true;
      } else errorVisible = true;
      return true;
    }),
    isDetached: () => detached,
  };
  const page = {
    url: () => url,
    waitForRequest: jest.fn(async () => ({ headers: () => ({ authorization: 'Bearer fake' }) })),
  };
  return { frame: frame as unknown as Frame, page: page as unknown as Page, typed, getSubmits: () => submits };
}

function createScraper(page: Page, frame: Frame) {
  const scraper = new VisaCalScraper({ companyId: 'visaCal' as never, startDate: new Date() });
  Object.assign(scraper, { page, loginFrame: frame });
  return scraper as unknown as { enterQuickLoginCode: (c: ReturnType<typeof quick>) => Promise<boolean> };
}

describe('Visa Cal quick login: pure helpers', () => {
  test('isQuickLogin is true only with an otpCodeRetriever function', () => {
    expect(isQuickLogin(quick(async () => '1'))).toBe(true);
    expect(isQuickLogin({ username: 'u', password: 'p' })).toBe(false);
  });

  test('createLoginFields uses id and card digits for quick login', () => {
    expect(createLoginFields(quick(async () => '1'))).toEqual([
      { selector: '[formcontrolname="id"]', value: '000000000' },
      { selector: '[formcontrolname="secondOtpParam"]', value: '0000' },
    ]);
  });

  test('createLoginFields is unchanged for username and password', () => {
    expect(createLoginFields({ username: 'u', password: 'p' })).toEqual([
      { selector: '[formcontrolname="userName"]', value: 'u' },
      { selector: '[formcontrolname="password"]', value: 'p' },
    ]);
  });
});

describe('Visa Cal password login: authorization capture', () => {
  function createAuthPage(ssoAuthorization?: string, apiAuthorization?: string): Page {
    const request = (authorization?: string) => (authorization ? { headers: () => ({ authorization }) } : undefined);
    return {
      waitForRequest: jest
        .fn()
        .mockImplementationOnce(async () => request(ssoAuthorization))
        .mockImplementationOnce(async () => request(apiAuthorization)),
      waitForResponse: jest.fn(async () => ({ json: async () => ({ result: { cards: [] } }) })),
      url: () => 'https://example.test/dashboard',
    } as unknown as Page;
  }

  function createAuthScraper(page: Page) {
    const scraper = new VisaCalScraper({ companyId: 'visaCal' as never, startDate: new Date() });
    Object.assign(scraper, { page });
    return scraper;
  }

  test('captures the token from the SSO request after password login', async () => {
    const scraper = createAuthScraper(createAuthPage('CALAuthScheme sso-token'));
    const options = scraper.getLoginOptions({ username: 'u', password: 'p' });

    await options.postAction?.();

    await expect(scraper.getAuthorizationHeader()).resolves.toBe('CALAuthScheme sso-token');
  });

  test('falls back to the first authorised API request when SSO is skipped', async () => {
    const scraper = createAuthScraper(createAuthPage(undefined, 'CALAuthScheme api-token'));
    const options = scraper.getLoginOptions({ username: 'u', password: 'p' });

    await options.postAction?.();

    await expect(scraper.getAuthorizationHeader()).resolves.toBe('CALAuthScheme api-token');
  });
});

describe('Visa Cal quick login: code entry', () => {
  beforeEach(() => mockDebug.mockClear());

  test('submits a sanitized code and reports the navigation', async () => {
    const { page, frame, typed, getSubmits } = createFakes(['accepted']);
    const result = await createScraper(page, frame).enterQuickLoginCode(quick(async () => ' 12-34 56 '));
    expect(result).toBe(true);
    expect(typed).toEqual(['123456']);
    expect(getSubmits()).toBe(1);
  });

  test('re-prompts after a wrong code, then succeeds', async () => {
    const { page, frame, typed } = createFakes(['wrong', 'accepted']);
    const retriever = jest.fn().mockResolvedValueOnce('000000').mockResolvedValueOnce('111111');
    const result = await createScraper(page, frame).enterQuickLoginCode(quick(retriever));
    expect(result).toBe(true);
    expect(retriever).toHaveBeenCalledTimes(2);
    expect(typed).toEqual(['000000', '111111']);
  });

  test('gives up after 3 wrong codes without leaking any code', async () => {
    const { page, frame, getSubmits } = createFakes(['wrong', 'wrong', 'wrong']);
    const codes = ['424242', '535353', '646464'];
    let i = 0;
    const error = await createScraper(page, frame)
      .enterQuickLoginCode(quick(async () => codes[i++]))
      .catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect(getSubmits()).toBe(3);
    codes.forEach(code => {
      expect((error as Error).message).not.toContain(code);
      expect(JSON.stringify(mockDebug.mock.calls)).not.toContain(code);
    });
  });

  test('fails clearly when no submit button is found', async () => {
    const { page, frame } = createFakes(['nobutton']);
    await expect(createScraper(page, frame).enterQuickLoginCode(quick(async () => '123456'))).rejects.toThrow(
      'could not find the button to submit the one-time code',
    );
  });

  test('restarts the token request wait before each submit', async () => {
    const { page, frame } = createFakes(['wrong', 'accepted']);
    await createScraper(page, frame).enterQuickLoginCode(quick(async () => '123456'));
    const timeouts = (page.waitForRequest as jest.Mock).mock.calls.map(c => (c[1] as { timeout: number }).timeout);
    expect(timeouts).toEqual([30000, 30000]);
  });
});
