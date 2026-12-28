import { ilMoment, parseDateOrFallback } from '../helpers/dates';
import { type Page } from 'puppeteer';
import { waitUntilElementFound } from '../helpers/elements-interactions';
import { fetchGetWithinPage } from '../helpers/fetch';
import { waitForNavigation } from '../helpers/navigation';
import { scrapeAccounts } from '../helpers/scrape-accounts';
import { getRawTransaction } from '../helpers/transactions';
import { type Transaction, TransactionStatuses, TransactionTypes } from '../transactions';
import { BaseScraperWithBrowser, LoginResults, type PossibleLoginResults } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { type ScraperOptions, type ScraperScrapingResult } from './interface';

const BASE_URL = 'https://start.telebank.co.il';
const DATE_FORMAT = 'YYYYMMDD';

interface ScrapedTransaction {
  OperationNumber: number;
  OperationDate: string;
  ValueDate: string;
  OperationAmount: number;
  OperationDescriptionToDisplay: string;
}

interface CurrentAccountInfo {
  AccountBalance: number;
}

interface ScrapedAccountData {
  UserAccountsData: {
    DefaultAccountNumber: string;
    UserAccounts: Array<{
      NewAccountInfo: {
        AccountID: string;
      };
    }>;
  };
}

interface ScrapedTransactionData {
  Error?: { MsgText: string };
  CurrentAccountLastTransactions?: {
    OperationEntry: ScrapedTransaction[];
    CurrentAccountInfo: CurrentAccountInfo;
    FutureTransactionsBlock?: {
      FutureTransactionEntry: ScrapedTransaction[];
    };
  };
}

export function convertTransactions(
  txns: ScrapedTransaction[],
  txnStatus: TransactionStatuses,
  options?: ScraperOptions,
): Transaction[] {
  if (!txns) {
    return [];
  }
  return txns.flatMap(txn => {
    if (!txn) {
      return [];
    }
    const date = parseDateOrFallback(txn.OperationDate, DATE_FORMAT);
    if (!date) {
      return [];
    }
    const processedDate = parseDateOrFallback(txn.ValueDate, DATE_FORMAT, txn.OperationDate) ?? date;
    const result: Transaction = {
      type: TransactionTypes.Normal,
      identifier: txn.OperationNumber,
      date,
      processedDate,
      originalAmount: txn.OperationAmount,
      originalCurrency: 'ILS',
      chargedAmount: txn.OperationAmount,
      description: txn.OperationDescriptionToDisplay,
      status: txnStatus,
    };

    if (options?.includeRawTransaction) {
      result.rawTransaction = getRawTransaction(txn);
    }

    return [result];
  });
}

export async function fetchAccountData(page: Page, options: ScraperOptions): Promise<ScraperScrapingResult> {
  const apiSiteUrl = `${BASE_URL}/Titan/gatewayAPI`;

  const accountDataUrl = `${apiSiteUrl}/userAccountsData`;
  const accountInfo = await fetchGetWithinPage<ScrapedAccountData>(page, accountDataUrl);

  if (!accountInfo) {
    return {
      success: false,
      errorType: ScraperErrorTypes.Generic,
      errorMessage: 'failed to get account data',
    };
  }

  const defaultStartMoment = ilMoment().subtract(1, 'years').add(2, 'day');
  const startDate = options.startDate || defaultStartMoment.toDate();
  const startMoment = ilMoment.max(defaultStartMoment, ilMoment(startDate));

  const startDateStr = startMoment.format(DATE_FORMAT);

  const accounts: string[] = (accountInfo.UserAccountsData?.UserAccounts ?? [])
    .filter(acc => !!acc?.NewAccountInfo?.AccountID)
    .map(acc => acc.NewAccountInfo.AccountID);

  const { accounts: accountsData, errors } = await scrapeAccounts(
    accounts,
    async accountNumber => {
      const txnsUrl = `${apiSiteUrl}/lastTransactions/${accountNumber}/Date?IsCategoryDescCode=True&IsTransactionDetails=True&IsEventNames=True&IsFutureTransactionFlag=True&FromDate=${startDateStr}`;
      const txnsResult = await fetchGetWithinPage<ScrapedTransactionData>(page, txnsUrl);
      if (!txnsResult || txnsResult.Error || !txnsResult.CurrentAccountLastTransactions) {
        throw new Error(txnsResult && txnsResult.Error ? txnsResult.Error.MsgText : 'failed to get transactions');
      }

      const accountCompletedTxns = convertTransactions(
        txnsResult.CurrentAccountLastTransactions.OperationEntry,
        TransactionStatuses.Completed,
        options,
      );
      const rawFutureTxns =
        txnsResult.CurrentAccountLastTransactions.FutureTransactionsBlock?.FutureTransactionEntry ?? [];
      const accountPendingTxns = convertTransactions(rawFutureTxns, TransactionStatuses.Pending, options);

      return {
        accountNumber,
        balance: txnsResult.CurrentAccountLastTransactions.CurrentAccountInfo?.AccountBalance,
        txns: [...accountCompletedTxns, ...accountPendingTxns],
      };
    },
    { debugName: 'discount' },
  );
  if (accountsData.length === 0 && errors.length > 0) {
    throw new Error(errors[0]);
  }

  const accountData = {
    success: true,
    accounts: accountsData,
  };

  return accountData;
}

export async function navigateOrErrorLabel(page: Page) {
  await Promise.race([waitForNavigation(page), waitUntilElementFound(page, '#general-error', true)]);
}

function getPossibleLoginResults(): PossibleLoginResults {
  const urls: PossibleLoginResults = {};
  urls[LoginResults.Success] = [
    `${BASE_URL}/apollo/retail/#/MY_ACCOUNT_HOMEPAGE`,
    `${BASE_URL}/apollo/retail2/#/MY_ACCOUNT_HOMEPAGE`,
    `${BASE_URL}/apollo/retail2/`,
    `${BASE_URL}/apollo/retail3/#/MY_ACCOUNT_HOMEPAGE`,
    `${BASE_URL}/apollo/retail3/`,
  ];
  urls[LoginResults.InvalidPassword] = [
    `${BASE_URL}/apollo/core/templates/lobby/masterPage.html#/LOGIN_PAGE`,
    `${BASE_URL}/login/#/LOGIN_PAGE`,
  ];
  urls[LoginResults.ChangePassword] = [`${BASE_URL}/apollo/core/templates/lobby/masterPage.html#/PWD_RENEW`];
  return urls;
}

function createLoginFields(credentials: ScraperSpecificCredentials) {
  return [
    { selector: '#tzId', value: credentials.id },
    { selector: '#tzPassword', value: credentials.password },
    { selector: '#aidnum', value: credentials.num },
  ];
}

type ScraperSpecificCredentials = { id: string; password: string; num: string };

class DiscountScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  getLoginOptions(credentials: ScraperSpecificCredentials) {
    return {
      loginUrl: `${BASE_URL}/login/#/LOGIN_PAGE`,
      checkReadiness: async () => waitUntilElementFound(this.page, '#tzId'),
      fields: createLoginFields(credentials),
      submitButtonSelector: '.sendBtn',
      postAction: async () => navigateOrErrorLabel(this.page),
      possibleResults: getPossibleLoginResults(),
    };
  }

  async fetchData() {
    return fetchAccountData(this.page, this.options);
  }
}

export default DiscountScraper;
