import {
  getCurrentUrl,
  waitForNavigation,
  waitForNavigationAndDomLoad,
  waitForRedirect,
  waitForUrl,
} from './navigation';

describe('navigation helpers', () => {
  test('waitForNavigation delegates to the page', async () => {
    const page = { waitForNavigation: jest.fn().mockResolvedValue(undefined) };

    await waitForNavigation(page as any, { waitUntil: 'load' });

    expect(page.waitForNavigation).toHaveBeenCalledWith({ waitUntil: 'load' });
  });

  test('waitForNavigationAndDomLoad uses domcontentloaded', async () => {
    const page = { waitForNavigation: jest.fn().mockResolvedValue(undefined) };

    await waitForNavigationAndDomLoad(page as any);

    expect(page.waitForNavigation).toHaveBeenCalledWith({ waitUntil: 'domcontentloaded' });
  });

  test('getCurrentUrl reads the server-side URL or the client-side location', async () => {
    const page = {
      url: jest.fn().mockReturnValue('https://example.com'),
      evaluate: jest.fn().mockResolvedValue('https://example.com/client'),
    };

    expect(getCurrentUrl(page as any)).toBe('https://example.com');
    await expect(getCurrentUrl(page as any, true)).resolves.toBe('https://example.com/client');
  });

  test('waitForRedirect resolves after the URL changes', async () => {
    const page = {
      url: jest.fn().mockReturnValueOnce('https://example.com/start').mockReturnValue('https://example.com/next'),
    };

    await expect(waitForRedirect(page as any, 1000)).resolves.toBeUndefined();
  });

  test('waitForRedirect ignores URLs in the ignore list', async () => {
    jest.useFakeTimers();
    const page = {
      url: jest
        .fn()
        .mockReturnValueOnce('https://example.com/start')
        .mockReturnValueOnce('https://example.com/ignored')
        .mockReturnValue('https://example.com/next'),
    };

    const result = waitForRedirect(page as any, 2000, false, ['https://example.com/ignored']);
    await jest.advanceTimersByTimeAsync(1000);

    await expect(result).resolves.toBeUndefined();
    jest.useRealTimers();
  });

  test('waitForUrl supports strings and regular expressions', async () => {
    const page = { url: jest.fn().mockReturnValue('https://example.com/account') };

    await expect(waitForUrl(page as any, 'https://example.com/account', 1000)).resolves.toBeUndefined();
    await expect(waitForUrl(page as any, /\/account$/, 1000)).resolves.toBeUndefined();
  });
});
