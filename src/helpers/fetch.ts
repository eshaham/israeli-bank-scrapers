import { type Page } from 'puppeteer';
import { TimeoutError } from './waiting';

const JSON_CONTENT_TYPE = 'application/json';

export const DEFAULT_FETCH_TIMEOUT = 60000;

function getJsonHeaders() {
  return {
    Accept: JSON_CONTENT_TYPE,
    'Content-Type': JSON_CONTENT_TYPE,
  };
}

function assertAutomationNotBlocked(status: number, responseText: string | null, url: string) {
  if (status === 429 || (responseText && /block automation|bot detection/i.test(responseText))) {
    throw new Error(
      `Automation detected and blocked by server. Status: ${status}, URL: ${url}. The site is actively blocking automated access. Consider: 1) Using showBrowser:true, 2) Adding longer delays, 3) Using residential proxies, 4) Running at different times of day`,
    );
  }
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

// Describes a body that failed to parse as JSON without echoing it. The body and the request
// (login payloads, auth headers) can hold credentials or account data, and these messages
// reach the caller as `errorMessage`, which is commonly logged or forwarded.
function describeUnparsableResponse(responseText: string | null) {
  const text = responseText ?? '';
  const kind = text.trimStart().startsWith('<') ? 'an HTML' : 'a non-JSON';
  return `${kind} response (${text.length} characters)`;
}

async function fetchWithTimeout(url: string, request: RequestInit, timeout: number): Promise<Response> {
  const signal = timeout > 0 ? AbortSignal.timeout(timeout) : undefined;

  try {
    return await fetch(url, signal ? { ...request, signal } : request);
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new TimeoutError(`Request to ${url} timed out after ${timeout}ms`);
    }
    throw error;
  }
}

async function readJsonResponse<TResult>(url: string, response: Response, timeout: number): Promise<TResult> {
  let responseText: string;

  try {
    responseText = await response.text();
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new TimeoutError(`Request to ${url} timed out after ${timeout}ms`);
    }
    throw error;
  }

  if (!response.ok) {
    assertAutomationNotBlocked(response.status, responseText, url);
    throw new Error(`Request to ${url} failed with status ${response.status}`);
  }

  if (response.status === 204 || responseText.trim() === '') {
    throw new Error(`Request to ${url} returned an empty response with status ${response.status}`);
  }

  try {
    return JSON.parse(responseText) as TResult;
  } catch {
    throw new Error(`Failed to parse JSON response from ${url} with status ${response.status}`);
  }
}

export async function fetchGet<TResult>(
  url: string,
  extraHeaders: Record<string, any>,
  timeout = DEFAULT_FETCH_TIMEOUT,
): Promise<TResult> {
  const headers = { ...getJsonHeaders(), ...extraHeaders };
  const response = await fetchWithTimeout(url, { method: 'GET', headers }, timeout);
  return readJsonResponse<TResult>(url, response, timeout);
}

export async function fetchPost<TResult = any>(
  url: string,
  data: Record<string, any>,
  extraHeaders: Record<string, any> = {},
  timeout = DEFAULT_FETCH_TIMEOUT,
): Promise<TResult> {
  const request = {
    method: 'POST',
    headers: { ...getJsonHeaders(), ...extraHeaders },
    body: JSON.stringify(data),
  };
  const response = await fetchWithTimeout(url, request, timeout);
  return readJsonResponse<TResult>(url, response, timeout);
}

export async function fetchGraphql<TResult>(
  url: string,
  query: string,
  variables: Record<string, unknown> = {},
  extraHeaders: Record<string, any> = {},
  timeout = DEFAULT_FETCH_TIMEOUT,
): Promise<TResult> {
  const result = await fetchPost<{ data?: TResult; errors?: Array<{ message: string }> }>(
    url,
    { operationName: null, query, variables },
    extraHeaders,
    timeout,
  );

  if (!result) {
    throw new Error(`GraphQL request to ${url} returned no response`);
  }

  if (result.errors?.length) {
    throw new Error(result.errors[0].message);
  }

  if (result.data === undefined) {
    throw new Error(`GraphQL request to ${url} returned no data`);
  }

  return result.data;
}

const WITHIN_PAGE_TIMEOUT_STATUS = -1;

type WithinPageRequestOptions = {
  url: string;
  method: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, any>;
  timeout: number;
};

export async function fetchWithinPageRequest({
  url,
  method,
  body,
  headers,
  timeout,
}: WithinPageRequestOptions): Promise<[string | null, number]> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let response: Response | undefined;
  const abortController = timeout > 0 ? new AbortController() : undefined;

  if (abortController) {
    timer = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, timeout);
  }

  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      body,
      headers,
      signal: abortController?.signal,
    });
    if (response.status === 204) {
      return [null, response.status];
    }
    return [await response.text(), response.status];
  } catch (e) {
    if (timedOut) {
      // This function is serialized and run inside the page, so it cannot reference module-level values.
      return [null, -1];
    }

    if (method === 'GET') {
      throw new Error(
        `fetchGetWithinPage error: ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}, url: ${url}, status: ${response?.status}`,
      );
    }

    throw e;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function fetchGetWithinPage<TResult>(
  page: Page,
  url: string,
  ignoreErrors = false,
  timeout = DEFAULT_FETCH_TIMEOUT,
): Promise<TResult | null> {
  const request: WithinPageRequestOptions = { url, method: 'GET', timeout };
  const [result, status] = await page.evaluate(fetchWithinPageRequest, request);

  if (status === WITHIN_PAGE_TIMEOUT_STATUS) {
    throw new TimeoutError(`Request to ${url} timed out after ${timeout}ms`);
  }

  if (!ignoreErrors) {
    assertAutomationNotBlocked(status, result, url);
  }

  if (result !== null) {
    try {
      return JSON.parse(result);
    } catch {
      if (!ignoreErrors) {
        throw new Error(
          `fetchGetWithinPage parse error: received ${describeUnparsableResponse(result)}, url: ${url}, status: ${status}`,
        );
      }
    }
  }
  return null;
}

export async function fetchPostWithinPage<TResult>(
  page: Page,
  url: string,
  data: Record<string, any>,
  extraHeaders: Record<string, any> = {},
  ignoreErrors = false,
  timeout = DEFAULT_FETCH_TIMEOUT,
): Promise<TResult | null> {
  const request: WithinPageRequestOptions = {
    url,
    method: 'POST',
    body: JSON.stringify(data),
    headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, extraHeaders),
    timeout,
  };
  const [resultText, status] = await page.evaluate(fetchWithinPageRequest, request);

  if (status === WITHIN_PAGE_TIMEOUT_STATUS) {
    throw new TimeoutError(`Request to ${url} timed out after ${timeout}ms`);
  }

  if (!ignoreErrors) {
    assertAutomationNotBlocked(status, resultText, url);
  }

  try {
    if (resultText !== null) {
      return JSON.parse(resultText);
    }
  } catch {
    if (!ignoreErrors) {
      throw new Error(
        `fetchPostWithinPage parse error: received ${describeUnparsableResponse(resultText)}, url: ${url}, status: ${status}`,
      );
    }
  }
  return null;
}
