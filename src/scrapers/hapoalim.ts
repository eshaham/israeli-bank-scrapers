import { ilMoment, parseDateOrFallback, type Moment } from '../helpers/dates';
import { type Page } from 'puppeteer';
import { randomUUID } from 'crypto';
import { getDebug, maskIdentifier } from '../helpers/debug';
import { scrapeAccounts } from '../helpers/scrape-accounts';
import { fetchGetWithinPage, fetchPostWithinPage } from '../helpers/fetch';
import { waitForRedirect } from '../helpers/navigation';
import { waitUntil } from '../helpers/waiting';
import { type Transaction, TransactionStatuses, TransactionTypes } from '../transactions';
import { BaseScraperWithBrowser, LoginResults, type PossibleLoginResults } from './base-scraper-with-browser';
import { type ScraperOptions } from './interface';
import { getRawTransaction } from '../helpers/transactions';

const debug = getDebug('hapoalim');

const DATE_FORMAT = 'YYYYMMDD';

// eslint-disable-next-line @typescript-eslint/no-namespace
declare namespace window {
  const bnhpApp: any;
}

interface ScrapedTransaction {
  serialNumber?: number;
  activityDescription?: string;
  eventAmount: number;
  valueDate?: string;
  eventDate?: string;
  referenceNumber?: number;
  ScrapedTransaction?: string;
  eventActivityTypeCode: number;
  currentBalance: number;
  pfmDetails: string;
  beneficiaryDetailsData?: {
    partyHeadline?: string;
    partyName?: string;
    messageHeadline?: string;
    messageDetail?: string;
  };
  additionalInformation?: unknown;
}

interface ScrapedPfmTransaction {
  transactionNumber: number;
}

type FetchedAccountData = {
  bankNumber: string;
  accountNumber: string;
  branchNumber: string;
  accountClosingReasonCode: number;
}[];

type FetchedAccountTransactionsData = {
  transactions: ScrapedTransaction[];
  // Page size the server actually applied. It ignores the requested numItemsPerPage and caps at 150.
  numItemsPerPage?: string | number;
};

type BalanceAndCreditLimit = {
  creditLimitAmount: number;
  creditLimitDescription: string;
  creditLimitUtilizationAmount: number;
  creditLimitUtilizationExistanceCode: number;
  creditLimitUtilizationPercent: number;
  currentAccountLimitsAmount: number;
  currentBalance: number;
  withdrawalBalance: number;
};

export function convertTransactions(
  txns: ScrapedTransaction[] | null | undefined,
  options?: ScraperOptions,
): Transaction[] {
  return (txns ?? []).flatMap(txn => {
    if (!txn) {
      return [];
    }
    const isOutbound = txn.eventActivityTypeCode === 2;
    const eventDate = parseDateOrFallback(txn.eventDate, DATE_FORMAT, txn.valueDate);
    if (!eventDate) {
      return [];
    }
    const processedDate = parseDateOrFallback(txn.valueDate, DATE_FORMAT, txn.eventDate) ?? eventDate;

    let memo = '';
    if (txn.beneficiaryDetailsData) {
      const { partyHeadline, partyName, messageHeadline, messageDetail } = txn.beneficiaryDetailsData;
      const memoLines: string[] = [];
      if (partyHeadline) {
        memoLines.push(partyHeadline);
      }

      if (partyName) {
        memoLines.push(`${partyName}.`);
      }

      if (messageHeadline) {
        memoLines.push(messageHeadline);
      }

      if (messageDetail) {
        memoLines.push(`${messageDetail}.`);
      }

      if (memoLines.length) {
        memo = memoLines.join(' ');
      }
    }

    const result: Transaction = {
      type: TransactionTypes.Normal,
      identifier: txn.referenceNumber,
      date: eventDate,
      processedDate,
      originalAmount: isOutbound ? -txn.eventAmount : txn.eventAmount,
      originalCurrency: 'ILS',
      chargedAmount: isOutbound ? -txn.eventAmount : txn.eventAmount,
      description: txn.activityDescription || '',
      status: txn.serialNumber === 0 ? TransactionStatuses.Pending : TransactionStatuses.Completed,
      memo,
    };

    if (options?.includeRawTransaction) {
      result.rawTransaction = getRawTransaction(txn);
    }

    return [result];
  });
}

export async function getRestContext(page: Page) {
  await waitUntil(() => {
    return page.evaluate(() => !!window.bnhpApp?.restContext);
  }, 'waiting for app data load');

  const result = await page.evaluate(() => {
    return window.bnhpApp.restContext;
  });

  return result.slice(1);
}

async function fetchPoalimXSRFWithinPage(
  page: Page,
  url: string,
  pageUuid: string,
): Promise<FetchedAccountTransactionsData | null> {
  const cookies = await page.cookies();
  const XSRFCookie = cookies.find(cookie => cookie.name === 'XSRF-TOKEN');
  const headers: Record<string, any> = {};
  if (XSRFCookie != null) {
    headers['X-XSRF-TOKEN'] = XSRFCookie.value;
  }
  headers.pageUuid = pageUuid;
  headers.uuid = randomUUID();
  headers['Content-Type'] = 'application/json;charset=UTF-8';
  return fetchPostWithinPage<FetchedAccountTransactionsData>(page, url, [], headers);
}

export async function getExtraScrap(
  txnsResult: FetchedAccountTransactionsData,
  baseUrl: string,
  page: Page,
  accountNumber: string,
): Promise<FetchedAccountTransactionsData> {
  const promises = txnsResult.transactions.map(async (transaction: ScrapedTransaction): Promise<ScrapedTransaction> => {
    const { pfmDetails, serialNumber } = transaction;
    if (serialNumber !== 0) {
      const url = `${baseUrl}${pfmDetails}&accountId=${accountNumber}&lang=he`;
      try {
        const extraTransactionDetails = (await fetchGetWithinPage<ScrapedPfmTransaction[]>(page, url)) || [];
        if (extraTransactionDetails && extraTransactionDetails.length) {
          const { transactionNumber } = extraTransactionDetails[0];
          if (transactionNumber) {
            return {
              ...transaction,
              referenceNumber: transactionNumber,
              additionalInformation: extraTransactionDetails,
            };
          }
        }
      } catch (error) {
        debug('failed to fetch extra transaction details, keeping original transaction: %s', error);
      }
    }
    return transaction;
  });
  const res = await Promise.all(promises);
  return { transactions: res };
}

/**
 * The transactions endpoint returns at most one page (currently 150 rows, newest first) and has no
 * page cursor, so a busy account silently loses its oldest rows. When a response comes back full,
 * split the date range in half and fetch each half, recursing until every window fits in one page.
 */
export async function fetchTransactionsInRange(
  fetchRange: (start: Moment, end: Moment) => Promise<FetchedAccountTransactionsData | null>,
  start: Moment,
  end: Moment,
): Promise<ScrapedTransaction[]> {
  const result = await fetchRange(start, end);
  const txns = result?.transactions ?? [];
  const pageSize = Number(result?.numItemsPerPage);
  const isFull = pageSize > 0 && txns.length >= pageSize;
  const days = end.diff(start, 'days');
  if (!isFull) {
    return txns;
  }
  if (days < 1) {
    debug(`a single day (${start.format(DATE_FORMAT)}) has ${txns.length} transactions, some may be missing`);
    return txns;
  }

  const mid = start.clone().add(Math.floor(days / 2), 'days');
  debug(
    `page full for ${start.format(DATE_FORMAT)}-${end.format(DATE_FORMAT)}, splitting at ${mid.format(DATE_FORMAT)}`,
  );
  const older = await fetchTransactionsInRange(fetchRange, start, mid);
  const newer = await fetchTransactionsInRange(fetchRange, mid.clone().add(1, 'day'), end);
  // Keep the server's newest-first order.
  return [...newer, ...older];
}

export async function getAccountTransactions(
  baseUrl: string,
  apiSiteUrl: string,
  page: Page,
  accountNumber: string,
  startDate: Moment | string,
  endDate: Moment | string,
  additionalTransactionInformation = false,
  options?: ScraperOptions,
) {
  const startMoment = typeof startDate === 'string' ? ilMoment(startDate, DATE_FORMAT) : startDate;
  const endMoment = typeof endDate === 'string' ? ilMoment(endDate, DATE_FORMAT) : endDate;
  const transactions = await fetchTransactionsInRange(
    (start, end) => {
      const txnsUrl = `${apiSiteUrl}/current-account/transactions?accountId=${accountNumber}&numItemsPerPage=1000&retrievalEndDate=${end.format(DATE_FORMAT)}&retrievalStartDate=${start.format(DATE_FORMAT)}&sortCode=1`;
      return fetchPoalimXSRFWithinPage(page, txnsUrl, '/current-account/transactions');
    },
    startMoment,
    endMoment,
  );
  const txnsResult: FetchedAccountTransactionsData = { transactions };

  const finalResult =
    additionalTransactionInformation && txnsResult?.transactions?.length
      ? await getExtraScrap(txnsResult, baseUrl, page, accountNumber)
      : txnsResult;

  return convertTransactions(finalResult?.transactions ?? [], options);
}

async function getAccountBalance(apiSiteUrl: string, page: Page, accountNumber: string) {
  const balanceAndCreditLimitUrl = `${apiSiteUrl}/current-account/composite/balanceAndCreditLimit?accountId=${accountNumber}&view=details&lang=he`;
  const balanceAndCreditLimit = await fetchGetWithinPage<BalanceAndCreditLimit>(page, balanceAndCreditLimitUrl);

  return balanceAndCreditLimit?.currentBalance;
}

export async function fetchAccountData(page: Page, baseUrl: string, options: ScraperOptions) {
  const restContext = await getRestContext(page);
  const apiSiteUrl = `${baseUrl}/${restContext}`;
  const accountDataUrl = `${baseUrl}/ServerServices/general/accounts`;

  debug('fetching accounts data');
  const accountsInfo = (await fetchGetWithinPage<FetchedAccountData>(page, accountDataUrl)) || [];
  const openAccountsInfo = accountsInfo.filter(account => account?.accountClosingReasonCode === 0);
  debug(
    'got %d open accounts from %d total accounts, fetching txns and balance',
    openAccountsInfo.length,
    accountsInfo.length,
  );

  const defaultStartMoment = ilMoment().subtract(1, 'years').add(1, 'day');
  const startDate = options.startDate || defaultStartMoment.toDate();
  const startMoment = ilMoment.max(defaultStartMoment, ilMoment(startDate));
  const { additionalTransactionInformation } = options;

  const endMoment = ilMoment();

  const { accounts, errors } = await scrapeAccounts(
    openAccountsInfo,
    async account => {
      debug('getting information for account %s', maskIdentifier(account.accountNumber));
      const accountNumber = `${account.bankNumber}-${account.branchNumber}-${account.accountNumber}`;

      const balance = await getAccountBalance(apiSiteUrl, page, accountNumber);
      const txns = await getAccountTransactions(
        baseUrl,
        apiSiteUrl,
        page,
        accountNumber,
        startMoment,
        endMoment,
        additionalTransactionInformation,
        options,
      );

      return {
        accountNumber,
        balance,
        txns,
      };
    },
    { debugName: 'hapoalim', label: account => maskIdentifier(account.accountNumber) },
  );
  if (accounts.length === 0 && errors.length > 0) {
    throw new Error(errors[0]);
  }

  const accountData = {
    success: true,
    accounts,
  };
  debug('fetching ended');
  return accountData;
}

function getPossibleLoginResults(baseUrl: string) {
  const urls: PossibleLoginResults = {};
  urls[LoginResults.Success] = [
    `${baseUrl}/portalserver/HomePage`,
    `${baseUrl}/ng-portals-bt/rb/he/homepage`,
    `${baseUrl}/ng-portals/rb/he/homepage`,
  ];
  urls[LoginResults.InvalidPassword] = [
    `${baseUrl}/AUTHENTICATE/LOGON?flow=AUTHENTICATE&state=LOGON&errorcode=1.6&callme=false`,
  ];
  urls[LoginResults.ChangePassword] = [
    `${baseUrl}/MCP/START?flow=MCP&state=START&expiredDate=null`,
    /\/ABOUTTOEXPIRE\/START/i,
  ];
  return urls;
}

function createLoginFields(credentials: ScraperSpecificCredentials) {
  return [
    { selector: '#userCode', value: credentials.userCode },
    { selector: '#password', value: credentials.password },
  ];
}

type ScraperSpecificCredentials = { userCode: string; password: string };

class HapoalimScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  get baseUrl() {
    return 'https://login.bankhapoalim.co.il';
  }

  getLoginOptions(credentials: ScraperSpecificCredentials) {
    return {
      loginUrl: `${this.baseUrl}/cgi-bin/poalwwwc?reqName=getLogonPage`,
      fields: createLoginFields(credentials),
      submitButtonSelector: '.login-btn',
      postAction: async () => waitForRedirect(this.page),
      possibleResults: getPossibleLoginResults(this.baseUrl),
    };
  }

  async fetchData() {
    return fetchAccountData(this.page, this.baseUrl, this.options);
  }
}

export default HapoalimScraper;
