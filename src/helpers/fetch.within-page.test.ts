import { createContext, runInContext } from 'vm';
import { DEFAULT_FETCH_TIMEOUT, fetchGetWithinPage, fetchPostWithinPage, fetchWithinPageRequest } from './fetch';

describe('within-page fetch request hardening', () => {
  test('fetchGetWithinPage passes a timeout to the browser request', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(['{"ok":true}', 200]) };

    await fetchGetWithinPage(page as any, 'https://api.test/resource', false, 1234);
    expect(page.evaluate).toHaveBeenCalledWith(fetchWithinPageRequest, {
      url: 'https://api.test/resource',
      method: 'GET',
      timeout: 1234,
    });

    await fetchGetWithinPage(page as any, 'https://api.test/resource');
    expect(page.evaluate).toHaveBeenLastCalledWith(fetchWithinPageRequest, {
      url: 'https://api.test/resource',
      method: 'GET',
      timeout: DEFAULT_FETCH_TIMEOUT,
    });
  });

  test('fetchPostWithinPage passes a timeout and request data to the browser request', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(['{"id":7}', 200]) };

    await fetchPostWithinPage(page as any, 'https://api.test/resource', { a: 1 }, { 'X-Custom': 'yes' }, false, 4321);
    expect(page.evaluate).toHaveBeenCalledWith(fetchWithinPageRequest, {
      url: 'https://api.test/resource',
      method: 'POST',
      body: '{"a":1}',
      headers: expect.objectContaining({
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Custom': 'yes',
      }),
      timeout: 4321,
    });
  });

  test('maps a browser-side timeout status to TimeoutError', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue([null, -1]) };

    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource', false, 25)).rejects.toThrow(
      'Request to https://api.test/resource timed out after 25ms',
    );
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {}, {}, false, 25)).rejects.toThrow(
      'Request to https://api.test/resource timed out after 25ms',
    );
  });

  test('does not include request data, headers or response bodies in parse errors', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(['<html>secret-body</html>', 200]) };

    const getRequest = fetchGetWithinPage(page as any, 'https://api.test/resource');
    await expect(getRequest).rejects.toThrow('fetchGetWithinPage parse error');
    await expect(getRequest).rejects.not.toThrow('secret-body');

    const postRequest = fetchPostWithinPage(
      page as any,
      'https://api.test/resource',
      { password: 'super-secret' },
      { Authorization: 'Bearer top-secret' },
    );
    await expect(postRequest).rejects.toThrow('fetchPostWithinPage parse error');
    await expect(postRequest).rejects.not.toThrow('super-secret');
    await expect(postRequest).rejects.not.toThrow('top-secret');
    await expect(postRequest).rejects.not.toThrow('secret-body');
  });

  // Coverage instrumentation injects module-scope counters into function.toString(), so the
  // serialized function can only be evaluated in isolation without instrumentation.
  const browserFunctionSource = fetchWithinPageRequest.toString();
  const coverageInstrumented = /\bcov_[A-Za-z0-9_]+\s*\(/.test(browserFunctionSource);
  (coverageInstrumented ? test.skip : test)(
    'fetchWithinPageRequest is self-contained when serialized for page.evaluate',
    async () => {
      const context = createContext({
        fetch: (_url: unknown, options?: RequestInit) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => {
              const error = new Error('aborted');
              error.name = 'AbortError';
              reject(error);
            });
          }),
        AbortController,
        setTimeout,
        clearTimeout,
      });

      const request = JSON.stringify({ url: 'https://api.test/slow', method: 'GET', timeout: 10 });
      const result = await runInContext(`(${browserFunctionSource})(${request})`, context);

      expect(Array.from(result as [string | null, number])).toEqual([null, -1]);
    },
  );

  test('returns a null body for browser-side 204 responses', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ status: 204 }) as typeof fetch;

    try {
      await expect(
        fetchWithinPageRequest({ url: 'https://api.test/empty', method: 'GET', timeout: 0 }),
      ).resolves.toEqual([null, 204]);
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('wraps browser-side GET failures with the request url', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error('net::ERR_FAILED')) as typeof fetch;

    try {
      await expect(fetchWithinPageRequest({ url: 'https://api.test/get', method: 'GET', timeout: 0 })).rejects.toThrow(
        'fetchGetWithinPage error: net::ERR_FAILED',
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('rethrows browser-side POST failures unchanged', async () => {
    const originalFetch = global.fetch;
    const networkError = new Error('net::ERR_FAILED');
    global.fetch = jest.fn().mockRejectedValue(networkError) as typeof fetch;

    try {
      await expect(fetchWithinPageRequest({ url: 'https://api.test/post', method: 'POST', timeout: 0 })).rejects.toBe(
        networkError,
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('fetchWithinPageRequest times out browser-side requests', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn(
      (_url: unknown, options?: RequestInit) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    ) as typeof fetch;

    try {
      await expect(
        fetchWithinPageRequest({ url: 'https://api.test/slow', method: 'GET', timeout: 10 }),
      ).resolves.toEqual([null, -1]);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
