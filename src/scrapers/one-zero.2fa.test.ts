import { CompanyTypes } from '../definitions';
import { fetchPost } from '../helpers/fetch';
import { ScraperErrorTypes } from './errors';
import OneZeroScraper from './one-zero';

jest.mock('../helpers/fetch', () => ({
  fetchGraphql: jest.fn(),
  fetchPost: jest.fn(),
}));

const mockFetchPost = fetchPost as jest.MockedFunction<typeof fetchPost>;

function createScraper() {
  return new OneZeroScraper({
    companyId: CompanyTypes.oneZero,
    startDate: new Date('2026-01-01T00:00:00Z'),
  });
}

describe('OneZero 2FA error results', () => {
  beforeEach(() => {
    mockFetchPost.mockReset();
  });

  test('returns an error result when triggering 2FA fails over the network', async () => {
    mockFetchPost.mockRejectedValue(new Error('network down'));

    await expect(createScraper().triggerTwoFactorAuth('+972501234567')).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'network down',
    });
  });

  test('returns an error result for a malformed 2FA trigger response', async () => {
    mockFetchPost.mockResolvedValueOnce({ resultData: {} }).mockResolvedValueOnce({});

    await expect(createScraper().triggerTwoFactorAuth('+972501234567')).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: expect.any(String),
    });
  });

  test('returns an error result when verifying the OTP fails', async () => {
    mockFetchPost
      .mockResolvedValueOnce({ resultData: { deviceToken: 'device' } })
      .mockResolvedValueOnce({ resultData: { otpContext: 'context' } })
      .mockRejectedValueOnce(new Error('OTP rejected'));

    const scraper = createScraper();
    await expect(scraper.triggerTwoFactorAuth('+972501234567')).resolves.toEqual({ success: true });
    await expect(scraper.getLongTermTwoFactorToken('123456')).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'OTP rejected',
    });
  });

  test('returns an error result when a login token request fails', async () => {
    mockFetchPost
      .mockResolvedValueOnce({ resultData: { idToken: 'id-token' } })
      .mockRejectedValueOnce(new Error('session request failed'));

    await expect(
      createScraper().login({
        email: 'user@example.com',
        password: 'password',
        otpLongTermToken: 'long-term-token',
      }),
    ).resolves.toEqual({
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'session request failed',
    });
  });
});
