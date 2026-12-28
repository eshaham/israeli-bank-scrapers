import { type HTTPResponse } from 'puppeteer';
import { CompanyTypes } from '../definitions';
import { clickButton } from '../helpers/elements-interactions';
import { LoginResults } from './base-scraper-with-browser';
import VisaCalScraper from './visa-cal';

jest.mock('../helpers/elements-interactions');

const authenticationUrl = 'https://connect.cal-online.co.il/col-rest/calconnect/authentication/synthetic-login';
const credentials = { username: 'synthetic-user', password: 'synthetic_password' };

function response(status: number, body: unknown, url = authenticationUrl, method = 'POST'): HTTPResponse {
  return {
    url: () => url,
    status: () => status,
    request: () => ({ method: () => method }),
    json: () => Promise.resolve(body),
  } as HTTPResponse;
}

function setup(submission: (matches: (value: HTTPResponse) => Promise<boolean>) => Promise<void>) {
  let url = 'https://www.cal-online.co.il/';
  let navigate: () => void;
  let matches: (value: HTTPResponse) => Promise<boolean>;
  const signals: AbortSignal[] = [];
  const page = {
    url: () => url,
    frames: () => [
      {
        url: () => 'https://connect.cal-online.co.il/',
        $: jest.fn().mockResolvedValue({ isVisible: () => Promise.resolve(true) }),
      },
    ],
    setUserAgent: jest.fn(),
    evaluate: () => Promise.resolve(url),
    waitForRequest: () => Promise.resolve({ headers: () => ({}) }),
    waitForNavigation: jest.fn(({ signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise<void>((resolve, reject) => {
        navigate = () => {
          url = 'https://digital-web.cal-online.co.il/dashboard';
          resolve();
        };
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }),
    waitForResponse: jest.fn((predicate, options?: { signal?: AbortSignal }) => {
      const { signal } = options ?? {};
      if (!signal) {
        return Promise.resolve({ json: () => Promise.resolve({ result: { cards: [] } }) });
      }
      signals.push(signal);
      return new Promise<HTTPResponse>((resolve, reject) => {
        matches = async value => {
          const matched = await predicate(value);
          if (matched) resolve(value);
          return matched;
        };
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }),
  };
  const scraper = Object.assign(
    new VisaCalScraper({ companyId: CompanyTypes.visaCal, startDate: new Date('2026-01-01') }),
    { page },
  );
  jest.spyOn(scraper, 'navigateTo').mockResolvedValue();
  jest.spyOn(scraper, 'fillInputs').mockResolvedValue();
  jest.mocked(clickButton).mockImplementation(async (_page, selector) => {
    if (selector === 'button[type="submit"]') await submission(matches);
  });
  return {
    scraper,
    succeed: () => navigate(),
    expectStopped: () => {
      expect(signals).toHaveLength(2);
      expect(signals.every(signal => signal.aborted)).toBe(true);
    },
  };
}

describe('VisaCal authentication responses', () => {
  it.each([
    [400, { modelState: { 'req.Password': ['Synthetic password validation error.'] } }],
    [400, { message: 'שם המשתמש או הסיסמה שהוזנו שגויים' }],
    [401, { message: 'שם המשתמש או הסיסמה שהוזנו שגויים' }],
  ])('returns INVALID_PASSWORD for explicit rejection (%s) without navigation', async (status, body) => {
    const context = setup(async matches => {
      expect(await matches(response(status, body))).toBe(true);
    });
    await expect(context.scraper.login(credentials)).resolves.toMatchObject({
      success: false,
      errorType: LoginResults.InvalidPassword,
    });
    context.expectStopped();
  });

  it('preserves successful navigation and ignores unrelated authentication failures', async () => {
    const context = setup(async matches => {
      for (const value of [
        response(200, {}),
        response(400, { modelState: { 'req.Captcha': ['Synthetic challenge failure.'] } }),
        response(400, { modelState: { 'req.Password': [' ', null] } }),
        response(401, { modelState: { 'req.Password': ['Synthetic error.'] } }),
        response(401, { message: 'Synthetic expired session.' }),
        response(429, { message: 'שם המשתמש או הסיסמה שהוזנו שגויים' }),
        response(400, { message: 'שם המשתמש או הסיסמה שהוזנו שגויים' }, 'https://example.com/'),
        response(400, { message: 'שם המשתמש או הסיסמה שהוזנו שגויים' }, authenticationUrl, 'GET'),
        Object.assign(response(400, {}), {
          json: () => Promise.reject(new SyntaxError('Synthetic non-JSON response.')),
        }),
      ]) {
        expect(await matches(value)).toBe(false);
      }
      context.succeed();
    });
    await expect(context.scraper.login(credentials)).resolves.toMatchObject({ success: true });
    context.expectStopped();
  });

  it('continues successful navigation when an authentication response body cannot be read', async () => {
    const unreadableResponse = Object.assign(response(400, {}), {
      json: () => Promise.reject(new Error('Synthetic body-read failure.')),
    });
    const context = setup(async matches => {
      expect(await matches(unreadableResponse)).toBe(false);
      context.succeed();
    });

    await expect(context.scraper.login(credentials)).resolves.toMatchObject({ success: true });
    context.expectStopped();
  });

  it('cleans up both waiters when submission fails', async () => {
    const context = setup(() => Promise.reject(new Error('Synthetic submit failure.')));
    await expect(context.scraper.login(credentials)).rejects.toThrow('Synthetic submit failure.');
    context.expectStopped();
  });
});
