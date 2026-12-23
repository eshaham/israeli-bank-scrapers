import nodeFetch from 'node-fetch';
import { type Page } from 'puppeteer';

const JSON_CONTENT_TYPE = 'application/json';

function getJsonHeaders() {
  return {
    Accept: JSON_CONTENT_TYPE,
    'Content-Type': JSON_CONTENT_TYPE,
  };
}

function assertAutomationNotBlocked(status: number, responseText: string | null, url: string) {
  if (
    status === 429 ||
    (responseText && /block automation|bot detection|sorry, you have been blocked|cloudflare/i.test(responseText))
  ) {
    throw new Error(
      `Automation detected and blocked by server. Status: ${status}, URL: ${url}. The site is actively blocking automated access. Consider: 1) Using showBrowser:true, 2) Adding longer delays, 3) Using residential proxies, 4) Running at different times of day`,
    );
  }
}

export async function fetchGet<TResult>(url: string, extraHeaders: Record<string, any>): Promise<TResult> {
  let headers = getJsonHeaders();
  if (extraHeaders) {
    headers = Object.assign(headers, extraHeaders);
  }
  const request = {
    method: 'GET',
    headers,
  };
  const fetchResult = await nodeFetch(url, request);

  if (fetchResult.status !== 200) {
    throw new Error(`sending a request to the institute server returned with status code ${fetchResult.status}`);
  }

  return fetchResult.json();
}

export async function fetchPost<TResult = any>(
  url: string,
  data: Record<string, any>,
  extraHeaders: Record<string, any> = {},
): Promise<TResult> {
  const request = {
    method: 'POST',
    headers: { ...getJsonHeaders(), ...extraHeaders },
    body: JSON.stringify(data),
  };
  const result = await nodeFetch(url, request);
  const responseText = await result.text();
  assertAutomationNotBlocked(result.status, responseText, url);
  try {
    return JSON.parse(responseText) as TResult;
  } catch (e) {
    throw new Error(
      `fetchPost parse error: ${e instanceof Error ? e.message : String(e)}, url: ${url}, status: ${result.status}, dataFields: ${JSON.stringify(Object.keys(data ?? {}))}, extraHeaderFields: ${JSON.stringify(Object.keys(extraHeaders ?? {}))}, result: ${responseText}`,
    );
  }
}

export async function fetchGraphql<TResult>(
  url: string,
  query: string,
  variables: Record<string, unknown> = {},
  extraHeaders: Record<string, any> = {},
): Promise<TResult> {
  const result = await fetchPost(url, { operationName: null, query, variables }, extraHeaders);
  if (result.errors?.length) {
    throw new Error(result.errors[0].message);
  }
  return result.data as Promise<TResult>;
}

export function fetchGetWithinPage<TResult>(page: Page, url: string): Promise<TResult | null> {
  return page.evaluate(innerUrl => {
    return new Promise<TResult | null>((resolve, reject) => {
      fetch(innerUrl, {
        credentials: 'include',
      })
        .then(result => {
          if (result.status === 204) {
            resolve(null);
          } else {
            resolve(result.json());
          }
        })
        .catch(e => {
          reject(e);
        });
    });
  }, url);
}

export async function fetchPostWithinPage<TResult>(
  page: Page,
  url: string,
  data: Record<string, any>,
  extraHeaders: Record<string, any> = {},
): Promise<TResult | null> {
  const [resultText, status] = await page.evaluate(
    async (innerUrl: string, innerData: Record<string, any>, innerExtraHeaders: Record<string, any>) => {
      const result = await fetch(innerUrl, {
        method: 'POST',
        body: JSON.stringify(innerData),
        credentials: 'include',
        // eslint-disable-next-line prefer-object-spread
        headers: Object.assign(
          { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          innerExtraHeaders,
        ),
      });
      if (result.status === 204) {
        // No content response
        return [null, result.status] as const;
      }
      return [await result.text(), result.status] as const;
    },
    url,
    data,
    extraHeaders,
  );

  assertAutomationNotBlocked(status, resultText, url);

  if (status === 204 || resultText === null) {
    return null;
  }

  try {
    return JSON.parse(resultText) as TResult;
  } catch (e) {
    throw new Error(
      `fetchPostWithinPage parse error: ${e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)}, url: ${url}, dataFields: ${JSON.stringify(Object.keys(data ?? {}))}, extraHeaderFields: ${JSON.stringify(Object.keys(extraHeaders ?? {}))}, result: ${resultText}`,
    );
  }
}
