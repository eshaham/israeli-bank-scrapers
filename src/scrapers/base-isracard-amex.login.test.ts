import { CompanyTypes } from '../definitions';
import { fetchPostWithinPage } from '../helpers/fetch';
import { ScraperErrorTypes } from './errors';
import IsracardScraper from './isracard';

jest.mock('../helpers/fetch', () => ({
  fetchGetWithinPage: jest.fn(),
  fetchPostWithinPage: jest.fn(),
}));

const mockFetchPostWithinPage = fetchPostWithinPage as jest.MockedFunction<typeof fetchPostWithinPage>;

function createScraper() {
  const page = {
    setRequestInterception: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    evaluate: jest.fn().mockResolvedValue('Mozilla/5.0 Chrome'),
    setUserAgent: jest.fn().mockResolvedValue(undefined),
    setCacheEnabled: jest.fn().mockResolvedValue(undefined),
    goto: jest.fn().mockResolvedValue({ ok: () => true, status: () => 200 }),
  };
  const scraper = new IsracardScraper({
    companyId: CompanyTypes.isracard,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
  (scraper as any).page = page;
  return scraper;
}

describe('Isracard login error results', () => {
  beforeEach(() => {
    mockFetchPostWithinPage.mockReset();
  });

  test('re-enables the page cache before navigating to the login page', async () => {
    mockFetchPostWithinPage.mockResolvedValue({
      Header: { Status: '1' },
      ValidateIdDataBean: { returnCode: '0' },
    });
    const scraper = createScraper();

    await scraper.login({ id: '123', password: 'password', card6Digits: '123456' });

    expect((scraper as any).page.setCacheEnabled).toHaveBeenCalledWith(true);
  });

  test('includes an errorMessage when a password change is required during validation', async () => {
    mockFetchPostWithinPage.mockResolvedValue({
      Header: { Status: '1' },
      ValidateIdDataBean: { returnCode: '4' },
    });

    await expect(createScraper().login({ id: '123', password: 'password', card6Digits: '123456' })).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.ChangePassword,
      errorMessage: 'Password change is required',
    });
  });

  test('includes an errorMessage on invalid credentials', async () => {
    mockFetchPostWithinPage.mockResolvedValue({
      Header: { Status: '1' },
      ValidateIdDataBean: { returnCode: '0' },
    });

    await expect(createScraper().login({ id: '123', password: 'password', card6Digits: '123456' })).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.InvalidPassword,
      errorMessage: 'Invalid username or password',
    });
  });
});
