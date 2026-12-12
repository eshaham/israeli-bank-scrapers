import {
  DEFAULT_FETCH_TIMEOUT,
  fetchGet,
  fetchGetWithinPage,
  fetchGraphql,
  fetchPost,
  fetchPostWithinPage,
  fetchWithinPageRequest,
} from './fetch';
import { TimeoutError } from './waiting';

const originalFetch = global.fetch;
let fetchMock: jest.Mock;

function createResponse({
  status = 200,
  body = '',
  url = 'https://api.test/resource',
}: {
  status?: number;
  body?: string;
  url?: string;
}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    text: jest.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe('node fetch helpers', () => {
  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('fetchGet parses a successful 200 JSON response', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{"ok":true}' }));

    await expect(fetchGet('https://api.test/resource', {})).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/resource',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Accept: 'application/json' }),
      }),
    );
  });

  test('fetchGet accepts other successful 2xx statuses', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 201, body: '{"created":true}' }));

    await expect(fetchGet('https://api.test/resource', {})).resolves.toEqual({ created: true });
  });

  test('fetchGet rejects a 4xx HTML response without leaking the body', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 404, body: '<html>blocked secret-token</html>' }));

    const request = fetchGet('https://api.test/resource', {});
    await expect(request).rejects.toThrow('Request to https://api.test/resource failed with status 404');
    await expect(request).rejects.not.toThrow('secret-token');
    await expect(request).rejects.not.toThrow('<html>');
  });

  test('fetchGet rejects a 5xx empty response', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 500, body: '' }));

    await expect(fetchGet('https://api.test/resource', {})).rejects.toThrow(
      'Request to https://api.test/resource failed with status 500',
    );
  });

  test('fetchGet rejects invalid JSON without leaking the response body', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: 'not-json secret-token' }));

    const request = fetchGet('https://api.test/resource', {});
    await expect(request).rejects.toThrow(
      'Failed to parse JSON response from https://api.test/resource with status 200',
    );
    await expect(request).rejects.not.toThrow('secret-token');
  });

  test('fetchGet rejects 204 and empty responses explicitly', async () => {
    fetchMock.mockResolvedValueOnce(createResponse({ status: 204 }));
    await expect(fetchGet('https://api.test/resource', {})).rejects.toThrow(
      'Request to https://api.test/resource returned an empty response with status 204',
    );

    fetchMock.mockResolvedValueOnce(createResponse({ body: '   ' }));
    await expect(fetchGet('https://api.test/resource', {})).rejects.toThrow(
      'Request to https://api.test/resource returned an empty response with status 200',
    );
  });

  test('maps a fetch timeout to TimeoutError', async () => {
    const timeoutError = new Error('The operation timed out');
    timeoutError.name = 'TimeoutError';
    fetchMock.mockRejectedValue(timeoutError);

    const request = fetchGet('https://api.test/resource', {}, 10);
    await expect(request).rejects.toBeInstanceOf(TimeoutError);
    await expect(request).rejects.toThrow('Request to https://api.test/resource timed out after 10ms');
  });

  test('maps a timeout while reading the response body to TimeoutError', async () => {
    const bodyTimeoutError = new Error('The operation timed out while reading the body');
    bodyTimeoutError.name = 'TimeoutError';
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      url: 'https://api.test/resource',
      text: jest.fn().mockRejectedValue(bodyTimeoutError),
    } as unknown as Response);

    const request = fetchGet('https://api.test/resource', {}, 10);

    await expect(request).rejects.toBeInstanceOf(TimeoutError);
    await expect(request).rejects.toThrow('Request to https://api.test/resource timed out after 10ms');
  });

  test('maps an abort to TimeoutError', async () => {
    const abortError = new Error('This operation was aborted');
    abortError.name = 'AbortError';
    fetchMock.mockRejectedValue(abortError);

    await expect(fetchGet('https://api.test/resource', {}, 10)).rejects.toBeInstanceOf(TimeoutError);
  });

  test('rethrows non-timeout network errors unchanged', async () => {
    const networkError = new Error('ECONNRESET');
    fetchMock.mockRejectedValue(networkError);

    await expect(fetchGet('https://api.test/resource', {})).rejects.toBe(networkError);
  });

  test('passes a timeout signal by default and skips it for a non-positive timeout', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{}' }));

    await fetchGet('https://api.test/resource', {});
    const defaultRequest = fetchMock.mock.calls[0][1] as RequestInit;
    expect(defaultRequest.signal).toBeInstanceOf(AbortSignal);
    expect(DEFAULT_FETCH_TIMEOUT).toBe(60000);

    fetchMock.mockResolvedValue(createResponse({ body: '{}' }));
    await fetchGet('https://api.test/resource', {}, 0);
    const noTimeoutRequest = fetchMock.mock.calls[1][1] as RequestInit;
    expect(noTimeoutRequest.signal).toBeUndefined();
  });

  test('fetchPost sends JSON and parses the response', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 201, body: '{"id":7}' }));

    await expect(fetchPost('https://api.test/resource', { a: 1 }, { 'X-Custom': 'yes' }, 1000)).resolves.toEqual({
      id: 7,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/resource',
      expect.objectContaining({
        method: 'POST',
        body: '{"a":1}',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Custom': 'yes',
        }),
      }),
    );
  });

  test('fetchPost rejects an empty 204 response explicitly', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 204 }));

    await expect(fetchPost('https://api.test/resource', {})).rejects.toThrow(
      'Request to https://api.test/resource returned an empty response with status 204',
    );
  });

  test('fetchGraphql returns data', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{"data":{"movements":[]}}' }));

    await expect(fetchGraphql('https://api.test/graphql', 'query { movements }', { a: 1 })).resolves.toEqual({
      movements: [],
    });
  });

  test('fetchGraphql throws the first GraphQL error', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{"errors":[{"message":"first"},{"message":"second"}]}' }));

    await expect(fetchGraphql('https://api.test/graphql', 'query { movements }')).rejects.toThrow('first');
  });

  test('fetchGraphql rejects an empty response', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 204 }));

    await expect(fetchGraphql('https://api.test/graphql', 'query { movements }')).rejects.toThrow(
      'Request to https://api.test/graphql returned an empty response with status 204',
    );
  });

  test('fetchGraphql rejects a response without data', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{"extensions":{}}' }));

    await expect(fetchGraphql('https://api.test/graphql', 'query { movements }')).rejects.toThrow(
      'GraphQL request to https://api.test/graphql returned no data',
    );
  });

  test('fetchGetWithinPage parses JSON and handles 204', async () => {
    const page = { evaluate: jest.fn().mockResolvedValueOnce(['{"ok":true}', 200]) };
    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource')).resolves.toEqual({ ok: true });

    page.evaluate.mockResolvedValueOnce([null, 204]);
    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource')).resolves.toBeNull();
  });

  test('fetchGetWithinPage handles blocked, parse and ignored errors', async () => {
    const blockedPage = { evaluate: jest.fn().mockResolvedValue(['blocked', 429]) };
    await expect(fetchGetWithinPage(blockedPage as any, 'https://api.test/resource')).rejects.toThrow(
      'Automation detected and blocked by server',
    );

    const invalidPage = { evaluate: jest.fn().mockResolvedValue(['not-json', 200]) };
    await expect(fetchGetWithinPage(invalidPage as any, 'https://api.test/resource')).rejects.toThrow(
      'fetchGetWithinPage parse error',
    );
    await expect(fetchGetWithinPage(invalidPage as any, 'https://api.test/resource', true)).resolves.toBeNull();

    await expect(fetchGetWithinPage(blockedPage as any, 'https://api.test/resource', true)).resolves.toBeNull();
  });

  test('fetchPostWithinPage parses JSON and handles 204', async () => {
    const page = { evaluate: jest.fn().mockResolvedValueOnce(['{"id":7}', 200]) };
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', { a: 1 })).resolves.toEqual({
      id: 7,
    });

    page.evaluate.mockResolvedValueOnce([null, 204]);
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {})).resolves.toBeNull();
  });

  test('fetchPostWithinPage handles parse errors and ignored errors', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue(['not-json', 200]) };

    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {})).rejects.toThrow(
      'fetchPostWithinPage parse error',
    );
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {}, {}, true)).resolves.toBeNull();
  });

  test('fetchPostWithinPage propagates page evaluation failures', async () => {
    const page = { evaluate: jest.fn().mockRejectedValue(new Error('evaluate failed')) };

    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {})).rejects.toThrow('evaluate failed');
  });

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

  test('fetchGetWithinPage maps a browser timeout to TimeoutError', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue([null, -1]) };

    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource', false, 10)).rejects.toBeInstanceOf(
      TimeoutError,
    );
    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource', false, 10)).rejects.toThrow(
      'Request to https://api.test/resource timed out after 10ms',
    );
  });

  test('fetchPostWithinPage maps a browser timeout to TimeoutError', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue([null, -1]) };

    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', { a: 1 })).rejects.toBeInstanceOf(
      TimeoutError,
    );
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', { a: 1 })).rejects.toThrow(
      `Request to https://api.test/resource timed out after ${DEFAULT_FETCH_TIMEOUT}ms`,
    );
  });

  test('ignoreErrors does not swallow browser timeouts', async () => {
    const page = { evaluate: jest.fn().mockResolvedValue([null, -1]) };

    await expect(fetchGetWithinPage(page as any, 'https://api.test/resource', true)).rejects.toBeInstanceOf(
      TimeoutError,
    );
    await expect(fetchPostWithinPage(page as any, 'https://api.test/resource', {}, {}, true)).rejects.toBeInstanceOf(
      TimeoutError,
    );
  });

  test('browser request helper resolves a response and clears its timer', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(createResponse({ body: '{"ok":true}' }));

      const request = fetchWithinPageRequest({
        url: 'https://api.test/resource',
        method: 'GET',
        timeout: DEFAULT_FETCH_TIMEOUT,
      });
      expect(jest.getTimerCount()).toBe(1);

      await expect(request).resolves.toEqual(['{"ok":true}', 200]);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  test('browser request helper returns a timeout sentinel on abort and clears its timer', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockImplementation(
        (_url: string, request: RequestInit) =>
          new Promise((_resolve, reject) => {
            request.signal?.addEventListener('abort', () => {
              const abortError = new Error('The operation was aborted');
              abortError.name = 'AbortError';
              reject(abortError);
            });
          }),
      );

      const request = fetchWithinPageRequest({
        url: 'https://api.test/resource',
        method: 'GET',
        timeout: 5000,
      });
      expect(jest.getTimerCount()).toBe(1);

      await jest.advanceTimersByTimeAsync(5000);

      await expect(request).resolves.toEqual([null, -1]);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  test('browser request helper propagates non-abort failures unchanged', async () => {
    const networkError = new Error('ECONNRESET');
    fetchMock.mockRejectedValue(networkError);

    await expect(
      fetchWithinPageRequest({ url: 'https://api.test/resource', method: 'POST', body: '{}', timeout: 20 }),
    ).rejects.toBe(networkError);
  });

  test('browser request helper sends POST body and headers', async () => {
    fetchMock.mockResolvedValue(createResponse({ body: '{"id":7}' }));

    await fetchWithinPageRequest({
      url: 'https://api.test/resource',
      method: 'POST',
      body: '{"a":1}',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Custom': 'yes' },
      timeout: DEFAULT_FETCH_TIMEOUT,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/resource',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: '{"a":1}',
        headers: expect.objectContaining({
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Custom': 'yes',
        }),
      }),
    );
  });

  test('does not include request headers or data in errors', async () => {
    fetchMock.mockResolvedValue(createResponse({ status: 401, body: '{"error":"denied"}' }));

    const request = fetchPost(
      'https://api.test/resource',
      { password: 'super-secret' },
      { Authorization: 'Bearer top-secret' },
    );

    await expect(request).rejects.not.toThrow('super-secret');
    await expect(request).rejects.not.toThrow('top-secret');
    await expect(request).rejects.toThrow('Request to https://api.test/resource failed with status 401');
  });
});
