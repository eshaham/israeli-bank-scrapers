import { EventEmitter } from 'events';
import { type IncomingMessage } from 'http';
import https from 'https';
import { type Page } from 'puppeteer';
import { PassThrough } from 'stream';
import { fetchGetWithinPage, fetchPost, fetchPostWithinPage } from './fetch';
import { TimeoutError } from './waiting';

function mockPage(responseText: string | null, status: number) {
  return { evaluate: jest.fn().mockResolvedValue([responseText, status]) } as unknown as Page;
}

const LOGIN_URL = 'https://bank.example/services/ProxyRequestHandler.ashx?reqName=performLogonI';
const LOGIN_REQUEST = { MisparZihuy: '123456789', Sisma: 'MySecretPass!', cardSuffix: '654321' };
const AUTH_HEADERS = { authorization: 'Bearer secret-session-token' };
const SECRETS = ['123456789', 'MySecretPass!', '654321', 'secret-session-token'];

describe('fetchPostWithinPage', () => {
  test('returns the parsed JSON body', async () => {
    const page = mockPage('{"status":"1"}', 200);

    await expect(fetchPostWithinPage(page, LOGIN_URL, LOGIN_REQUEST, AUTH_HEADERS)).resolves.toEqual({ status: '1' });
  });

  test('returns null for a 204 response', async () => {
    const page = mockPage(null, 204);

    await expect(fetchPostWithinPage(page, LOGIN_URL, LOGIN_REQUEST)).resolves.toBeNull();
  });

  test('keeps credentials, headers and the response body out of the parse error', async () => {
    const responseBody = '<html><body>Access denied for account 99-888-777666</body></html>';
    const page = mockPage(responseBody, 403);

    const error: Error = await fetchPostWithinPage(page, LOGIN_URL, LOGIN_REQUEST, AUTH_HEADERS).then(
      () => {
        throw new Error('expected fetchPostWithinPage to throw');
      },
      (e: Error) => e,
    );

    expect(error.message).toContain('fetchPostWithinPage parse error');
    expect(error.message).toContain(LOGIN_URL);
    expect(error.message).toContain('status: 403');
    expect(error.message).toContain('an HTML response');
    for (const secret of [...SECRETS, '99-888-777666', 'Access denied']) {
      expect(error.message).not.toContain(secret);
    }
  });

  test('returns null instead of throwing when errors are ignored', async () => {
    const page = mockPage('<html></html>', 500);

    await expect(fetchPostWithinPage(page, LOGIN_URL, LOGIN_REQUEST, {}, true)).resolves.toBeNull();
  });

  test('still reports automation blocking', async () => {
    const page = mockPage('Too many requests', 429);

    await expect(fetchPostWithinPage(page, LOGIN_URL, LOGIN_REQUEST)).rejects.toThrow(
      'Automation detected and blocked by server',
    );
  });
});

describe('fetchGetWithinPage', () => {
  const DATA_URL = 'https://bank.example/api/accounts';

  test('returns the parsed JSON body', async () => {
    const page = mockPage('[{"accountNumber":"1"}]', 200);

    await expect(fetchGetWithinPage(page, DATA_URL)).resolves.toEqual([{ accountNumber: '1' }]);
  });

  test('keeps the response body out of the parse error', async () => {
    // A short body is quoted in full by the JSON parser's own error message, so it must not be forwarded either.
    const page = mockPage('balance=1234.56', 200);

    await expect(fetchGetWithinPage(page, DATA_URL)).rejects.toThrow(
      `fetchGetWithinPage parse error: received a non-JSON response (15 characters), url: ${DATA_URL}, status: 200`,
    );
  });

  test('returns null instead of throwing when errors are ignored', async () => {
    const page = mockPage('not json', 200);

    await expect(fetchGetWithinPage(page, DATA_URL, true)).resolves.toBeNull();
  });
});

const URL = 'https://example.com/api';
const CLIENT_CERT = { cert: 'CERT', key: 'KEY' };

function mockFetch(status: number, body: string) {
  return jest.spyOn(global, 'fetch').mockResolvedValue(new Response(body, { status }));
}

function mockHttpsRequest(status: number, body: string) {
  return jest.spyOn(https, 'request').mockImplementation((_url, _options, callback) => {
    const response = Object.assign(new PassThrough(), { statusCode: status });
    const request = Object.assign(new EventEmitter(), {
      setTimeout: () => request,
      end: () => {
        callback?.(response as unknown as IncomingMessage);
        response.end(body);
      },
    });
    return request as unknown as ReturnType<typeof https.request>;
  });
}

function mockHttpsRequestThatHangs() {
  return jest.spyOn(https, 'request').mockImplementation(() => {
    let onTimeout: (() => void) | undefined;
    const request = Object.assign(new EventEmitter(), {
      setTimeout: (_ms: number, callback: () => void) => {
        onTimeout = callback;
        return request;
      },
      destroy: (error: Error) => request.emit('error', error),
      end: () => onTimeout?.(),
    });
    return request as unknown as ReturnType<typeof https.request>;
  });
}

describe('fetchPost', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('should return the parsed JSON response', async () => {
    mockFetch(200, '{"ok":true}');

    await expect(fetchPost(URL, { a: 1 })).resolves.toEqual({ ok: true });
  });

  test('should throw with the status code when the response is not JSON', async () => {
    mockFetch(403, '<!DOCTYPE html>');

    await expect(fetchPost(URL, {})).rejects.toThrow('status code 403');
  });

  test('should include the url when the response is not JSON', async () => {
    mockFetch(403, '<!DOCTYPE html>');

    await expect(fetchPost(URL, {})).rejects.toThrow(URL);
  });

  test('should keep the request and the response body out of the non-JSON error', async () => {
    mockHttpsRequest(403, '<html>Access denied for account 99-888-777666</html>');

    const error: Error = await fetchPost(URL, LOGIN_REQUEST, AUTH_HEADERS, CLIENT_CERT).then(
      () => {
        throw new Error('expected fetchPost to throw');
      },
      (e: Error) => e,
    );

    for (const secret of [...SECRETS, '99-888-777666']) {
      expect(error.message).not.toContain(secret);
    }
  });

  test('should send the client certificate and Android Conscrypt TLS options through https.request', async () => {
    const request = mockHttpsRequest(200, '{"ok":true}');

    await expect(fetchPost(URL, { a: 1 }, {}, CLIENT_CERT)).resolves.toEqual({ ok: true });

    expect(request).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({
        method: 'POST',
        cert: 'CERT',
        key: 'KEY',
        requestOCSP: true,
        ecdhCurve: 'X25519:P-256:P-384',
        ALPNProtocols: ['http/1.1'],
      }),
      expect.any(Function),
    );
  });

  test('should throw with the status code when the mTLS response is not JSON', async () => {
    mockHttpsRequest(403, '<!DOCTYPE html>');

    await expect(fetchPost(URL, {}, {}, CLIENT_CERT)).rejects.toThrow('status code 403');
  });

  test('should reject with a TimeoutError when the mTLS request is inactive', async () => {
    mockHttpsRequestThatHangs();

    await expect(fetchPost(URL, {}, {}, CLIENT_CERT)).rejects.toThrow(TimeoutError);
  });
});
