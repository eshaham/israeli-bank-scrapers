import { type Page } from 'puppeteer';
import { fetchGetWithinPage, fetchPostWithinPage } from './fetch';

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
