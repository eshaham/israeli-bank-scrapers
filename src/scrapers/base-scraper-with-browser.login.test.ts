jest.mock('puppeteer', () => ({
  __esModule: true,
  default: {
    launch: jest.fn(),
  },
}));

jest.mock('../helpers/elements-interactions', () => ({
  clickButton: jest.fn().mockResolvedValue(undefined),
  fillInput: jest.fn().mockResolvedValue(undefined),
  waitUntilElementFound: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../helpers/navigation', () => ({
  getCurrentUrl: jest.fn(),
  waitForNavigation: jest.fn().mockResolvedValue(undefined),
}));

import { type Page } from 'puppeteer';
import { CompanyTypes, ScraperProgressTypes } from '../definitions';
import { clickButton, fillInput, waitUntilElementFound } from '../helpers/elements-interactions';
import { getCurrentUrl, waitForNavigation } from '../helpers/navigation';
import {
  BaseScraperWithBrowser,
  LoginResults,
  type LoginOptions,
  type PossibleLoginResults,
} from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { type ScraperCredentials } from './interface';

type Credentials = Extract<ScraperCredentials, { userCode: string }>;

const credentials: Credentials = { userCode: 'user', password: 'password' };

const clickButtonMock = clickButton as jest.Mock;
const fillInputMock = fillInput as jest.Mock;
const waitUntilElementFoundMock = waitUntilElementFound as jest.Mock;
const getCurrentUrlMock = getCurrentUrl as jest.Mock;
const waitForNavigationMock = waitForNavigation as jest.Mock;

function createPage() {
  return {
    setUserAgent: jest.fn().mockResolvedValue(undefined),
    goto: jest.fn().mockResolvedValue({ ok: () => true, status: () => 200 }),
  };
}

function createPossibleResults(): PossibleLoginResults {
  return {
    [LoginResults.Success]: [/success/],
    [LoginResults.InvalidPassword]: [/invalid/],
    [LoginResults.ChangePassword]: ['https://example.com/change-password'],
    [LoginResults.UnknownError]: [options => Promise.resolve((options?.value ?? '').includes('unknown'))],
  };
}

function createLoginOptions(overrides: Partial<LoginOptions> = {}): LoginOptions {
  return {
    loginUrl: 'https://example.com/login',
    fields: [
      { selector: '#user', value: credentials.userCode },
      { selector: '#password', value: credentials.password },
    ],
    submitButtonSelector: '#submit',
    possibleResults: createPossibleResults(),
    ...overrides,
  };
}

class TestLoginScraper extends BaseScraperWithBrowser<Credentials> {
  optionsForLogin: LoginOptions = createLoginOptions();

  setPage(page: Page) {
    this.page = page;
  }

  getLoginOptions() {
    return this.optionsForLogin;
  }
}

function createScraper(loginOptions: Partial<LoginOptions> = {}) {
  const scraper = new TestLoginScraper({
    companyId: CompanyTypes.hapoalim,
    startDate: new Date('2024-01-01'),
    showBrowser: false,
  } as any);
  scraper.optionsForLogin = createLoginOptions(loginOptions);
  const page = createPage();
  scraper.setPage(page as unknown as Page);
  return { scraper, page };
}

describe('BaseScraperWithBrowser.login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getCurrentUrlMock.mockResolvedValue('https://example.com/success');
  });

  test('logs in with fields, submit button, navigation wait and success result', async () => {
    const { scraper } = createScraper();
    const progress: ScraperProgressTypes[] = [];
    scraper.onProgress((_companyId, payload) => progress.push(payload.type));

    const result = await scraper.login(credentials);

    expect(result).toEqual({ success: true });
    expect(getCurrentUrlMock).toHaveBeenCalledWith(expect.anything(), true);
    expect(waitUntilElementFoundMock).toHaveBeenCalledWith(expect.anything(), '#submit');
    expect(fillInputMock).toHaveBeenCalledTimes(2);
    expect(clickButtonMock).toHaveBeenCalledWith(expect.anything(), '#submit');
    expect(waitForNavigationMock).toHaveBeenCalled();
    expect(progress).toEqual([ScraperProgressTypes.LoggingIn, ScraperProgressTypes.LoginSuccess]);
  });

  test('maps an invalid password result', async () => {
    getCurrentUrlMock.mockResolvedValue('https://example.com/invalid');
    const { scraper } = createScraper();

    const result = await scraper.login(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.InvalidPassword,
      errorMessage: 'Login failed with INVALID_PASSWORD error',
    });
  });

  test('maps a change password result', async () => {
    getCurrentUrlMock.mockResolvedValue('https://example.com/change-password');
    const { scraper } = createScraper();

    const result = await scraper.login(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.ChangePassword,
      errorMessage: 'Password change is required',
    });
  });

  test('maps an unknown result to a general error', async () => {
    getCurrentUrlMock.mockResolvedValue('https://example.com/unknown');
    const { scraper } = createScraper();

    const result = await scraper.login(credentials);

    expect(result).toEqual({
      success: false,
      errorType: ScraperErrorTypes.General,
      errorMessage: 'Login failed with UNKNOWN_ERROR error',
    });
  });

  test('uses checkReadiness instead of waiting for the submit button', async () => {
    const checkReadiness = jest.fn().mockResolvedValue(undefined);
    const { scraper } = createScraper({ checkReadiness });

    await scraper.login(credentials);

    expect(checkReadiness).toHaveBeenCalledTimes(1);
    expect(waitUntilElementFoundMock).not.toHaveBeenCalled();
  });

  test('sets a custom user agent', async () => {
    const { scraper, page } = createScraper({ userAgent: 'custom-agent' });

    await scraper.login(credentials);

    expect(page.setUserAgent).toHaveBeenCalledWith('custom-agent');
  });

  test('uses preAction frame and custom submit action', async () => {
    const frame = createPage();
    const preAction = jest.fn().mockResolvedValue(frame);
    const submitButtonSelector = jest.fn().mockResolvedValue(undefined);
    const { scraper } = createScraper({ preAction, submitButtonSelector });

    await scraper.login(credentials);

    expect(preAction).toHaveBeenCalledTimes(1);
    expect(submitButtonSelector).toHaveBeenCalledTimes(1);
    expect(clickButtonMock).not.toHaveBeenCalled();
    expect(fillInputMock).toHaveBeenCalledWith(frame, '#user', credentials.userCode);
  });

  test('uses postAction instead of waiting for navigation', async () => {
    const postAction = jest.fn().mockResolvedValue(undefined);
    const { scraper } = createScraper({ postAction });

    await scraper.login(credentials);

    expect(postAction).toHaveBeenCalledTimes(1);
    expect(waitForNavigationMock).not.toHaveBeenCalled();
  });

  test('returns a general error when there is no page or no credentials', async () => {
    const scraper = new TestLoginScraper({
      companyId: CompanyTypes.hapoalim,
      startDate: new Date('2024-01-01'),
      showBrowser: false,
    } as any);

    await expect(scraper.login(credentials)).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.General,
      errorMessage: 'Missing credentials or browser page',
    });

    const { scraper: initialized } = createScraper();
    await expect(initialized.login(undefined as unknown as Credentials)).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.General,
      errorMessage: 'Missing credentials or browser page',
    });
  });

  test('handles an empty fields list', async () => {
    const { scraper } = createScraper({ fields: [] });

    await scraper.login(credentials);

    expect(fillInputMock).not.toHaveBeenCalled();
  });
});

describe('BaseScraperWithBrowser.navigateTo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('accepts a null response', async () => {
    const { scraper, page } = createScraper();
    page.goto.mockResolvedValue(null);

    await expect(scraper.navigateTo('https://example.com')).resolves.toBeUndefined();
  });

  test('rejects an undefined response', async () => {
    const { scraper, page } = createScraper();
    page.goto.mockResolvedValue(undefined);

    await expect(scraper.navigateTo('https://example.com')).rejects.toThrow(
      'Error while trying to navigate to url https://example.com, response is undefined',
    );
  });

  test('rejects a non-ok response after retries are exhausted', async () => {
    const { scraper, page } = createScraper();
    page.goto.mockResolvedValue({ ok: () => false, status: () => 500 });

    await expect(scraper.navigateTo('https://example.com', 'load', 0)).rejects.toThrow(
      'Failed to navigate to url https://example.com, status code: 500',
    );
  });

  test('retries a failed navigation and succeeds', async () => {
    const { scraper, page } = createScraper();
    page.goto
      .mockResolvedValueOnce({ ok: () => false, status: () => 503 })
      .mockResolvedValueOnce({ ok: () => true, status: () => 200 });

    await scraper.navigateTo('https://example.com', 'load', 1);

    expect(page.goto).toHaveBeenCalledTimes(2);
  });
});
