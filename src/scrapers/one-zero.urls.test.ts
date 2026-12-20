import { CompanyTypes } from '../definitions';
import { fetchPost } from '../helpers/fetch';
import OneZeroScraper from './one-zero';

jest.mock('../helpers/fetch', () => ({
  fetchGraphql: jest.fn(),
  fetchPost: jest.fn(),
}));

const mockFetchPost = fetchPost as jest.MockedFunction<typeof fetchPost>;

describe('OneZero identity server URLs', () => {
  test('uses single-slash identity endpoints', async () => {
    mockFetchPost
      .mockResolvedValueOnce({ resultData: { deviceToken: 'device' } })
      .mockResolvedValueOnce({ resultData: { otpContext: 'context' } });

    const scraper = new OneZeroScraper({
      companyId: CompanyTypes.oneZero,
      startDate: new Date('2026-01-01T00:00:00Z'),
    });

    await expect(scraper.triggerTwoFactorAuth('+972501234567')).resolves.toEqual({ success: true });
    expect(mockFetchPost.mock.calls.map(([url]) => url)).toEqual([
      'https://identity.tfd-bank.com/v1/devices/token',
      'https://identity.tfd-bank.com/v1/otp/prepare',
    ]);
  });
});
