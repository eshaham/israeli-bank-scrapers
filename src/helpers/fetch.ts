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

  if (result.errors?.length) {
    throw new Error(result.errors[0].message);
  }

  if (result.data === undefined) {
    throw new Error(`GraphQL request to ${url} returned no data`);
  }

  return result.data;
}

export async function fetchGetWithinPage<TResult>(
  page: Page,
  url: string,
  ignoreErrors = false,
): Promise<TResult | null> {
  const [result, status] = await page.evaluate(async innerUrl => {
    let response: Response | undefined;
    try {
      response = await fetch(innerUrl, { credentials: 'include' });
      if (response.status === 204) {
        return [null, response.status] as const;
      }
      return [await response.text(), response.status] as const;
    } catch (e) {
      throw new Error(
        `fetchGetWithinPage error: ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}, url: ${innerUrl}, status: ${response?.status}`,
      );
    }
  }, url);

  if (!ignoreErrors) {
    assertAutomationNotBlocked(status, result, url);
  }

  if (result !== null) {
    try {
      return JSON.parse(result);
    } catch (e) {
      if (!ignoreErrors) {
        throw new Error(
          `fetchGetWithinPage parse error: ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}, url: ${url}, result: ${result}, status: ${status}`,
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
): Promise<TResult | null> {
  const [resultText, status] = await page.evaluate(
    async (innerUrl: string, innerData: Record<string, any>, innerExtraHeaders: Record<string, any>) => {
      const response = await fetch(innerUrl, {
        method: 'POST',
        body: JSON.stringify(innerData),
        credentials: 'include',

        headers: Object.assign(
          { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          innerExtraHeaders,
        ),
      });
      if (response.status === 204) {
        return [null, response.status] as const;
      }
      return [await response.text(), response.status] as const;
    },
    url,
    data,
    extraHeaders,
  );

  if (!ignoreErrors) {
    assertAutomationNotBlocked(status, resultText, url);
  }

  try {
    if (resultText !== null) {
      return JSON.parse(resultText);
    }
  } catch (e) {
    if (!ignoreErrors) {
      throw new Error(
        `fetchPostWithinPage parse error: ${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}, url: ${url}, data: ${JSON.stringify(data)}, extraHeaders: ${JSON.stringify(extraHeaders)}, result: ${resultText}`,
      );
    }
  }
  return null;
}
