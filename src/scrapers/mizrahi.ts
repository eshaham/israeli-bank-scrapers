import { ilMoment, parseDateOrFallback } from '../helpers/dates';
import { type Frame, type HTTPRequest, type Page } from 'puppeteer';
import { SHEKEL_CURRENCY } from '../constants';
import { parseAmount } from '../helpers/amounts';
import {
  pageEvalAll,
  waitUntilElementDisappear,
  waitUntilElementFound,
  waitUntilIframeFound,
} from '../helpers/elements-interactions';
import { fetchPostWithinPage } from '../helpers/fetch';
import { waitForUrl } from '../helpers/navigation';
import { type Transaction, TransactionStatuses, TransactionTypes, type TransactionsAccount } from '../transactions';
import { BaseScraperWithBrowser, LoginResults, type PossibleLoginResults } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { getDebug } from '../helpers/debug';
import { getRawTransaction } from '../helpers/transactions';
import { scrapeAccounts as scrapeAccountsHelper } from '../helpers/scrape-accounts';
import { type ScraperOptions } from './interface';

const debug = getDebug('mizrahi');

interface ScrapedTransaction {
  RecTypeSpecified: boolean;
  MC02PeulaTaaEZ: string;
  MC02SchumEZ: number;
  MC02AsmahtaMekoritEZ: string;
  MC02TnuaTeurEZ: string;
  IsTodayTransaction: boolean;
  MC02ErehTaaEZ: string;
  MC02ShowDetailsEZ?: string;
  MC02KodGoremEZ: any;
  MC02SugTnuaKaspitEZ: any;
  MC02AgidEZ: any;
  MC02SeifMaralEZ: any;
  MC02NoseMaralEZ: any;
  TransactionNumber: any;
}

interface ScrapedTransactionsResult {
  header: {
    success: boolean;
    messages: { text: string }[];
  };
  body: {
    fields: {
      Yitra: string;
    };
    table: {
      rows: ScrapedTransaction[];
    };
  };
}

type MoreDetailsResponse = {
  body: {
    fields: [
      [
        {
          Records: [
            {
              Fields: Array<{
                Label: string;
                Value: string;
              }>;
            },
          ];
        },
      ],
    ];
  };
};

type MoreDetails = {
  entries: Record<string, string>;
  memo: string | undefined;
};

const BASE_WEBSITE_URL = 'https://www.mizrahi-tefahot.co.il';
const LOGIN_URL = `${BASE_WEBSITE_URL}/login/index.html#/auth-page-he`;
const BASE_APP_URL = 'https://mto.mizrahi-tefahot.co.il';
const AFTER_LOGIN_BASE_URL = /https:\/\/mto\.mizrahi-tefahot\.co\.il\/OnlineApp\/.*/;
const OSH_PAGE = '/osh/legacy/legacy-Osh-Main';
const TRANSACTIONS_PAGE = '/osh/legacy/root-main-osh-p428New';
const TRANSACTIONS_REQUEST_URLS = [
  `${BASE_APP_URL}/OnlinePilot/api/SkyOSH/get428Index`,
  `${BASE_APP_URL}/Online/api/SkyOSH/get428Index`,
];
const TRANSACTIONS_REQUEST_TIMEOUT_MS = 25000;
const PENDING_TRANSACTIONS_PAGE = '/osh/legacy/legacy-Osh-p420';
const PENDING_TRANSACTIONS_IFRAME = 'p420.aspx';
const MORE_DETAILS_URL = `${BASE_APP_URL}/Online/api/OSH/getMaherBerurimSMF`;
const CHANGE_PASSWORD_URL = /https:\/\/www\.mizrahi-tefahot\.co\.il\/login\/index\.html#\/change(?:-pass|\/pass-he)$/;
const DATE_FORMAT = 'DD/MM/YYYY';
const MAX_ROWS_PER_REQUEST = 10000000000;

const usernameSelector = '#userNumberDesktopHeb';
const passwordSelector = '#passwordDesktopHeb';
const submitButtonSelector = 'button.btn.btn-primary';
const invalidPasswordSelector = 'a[href*="https://sc.mizrahi-tefahot.co.il/SCServices/SC/P010.aspx"]';
const afterLoginSelector = '#dropdownBasic';
const loginSpinnerSelector = 'div.ngx-overlay.loading-foreground';
const accountDropDownItemSelector = '#AccountPicker .item';
const pendingTrxIdentifierId = '#ctl00_ContentPlaceHolder2_panel1';
const checkingAccountTabHebrewName = 'עובר ושב';
const checkingAccountTabEnglishName = 'Checking Account';
const genericDescriptions = ['העברת יומן לבנק זר מסניף זר'];

function createLoginFields(credentials: ScraperSpecificCredentials) {
  return [
    { selector: usernameSelector, value: credentials.username },
    { selector: passwordSelector, value: credentials.password },
  ];
}

async function isLoggedIn(options: { page?: Page | undefined } | undefined) {
  if (!options?.page) {
    return false;
  }
  const oshXPath = `//a//span[contains(., "${checkingAccountTabHebrewName}") or contains(., "${checkingAccountTabEnglishName}")]`;
  const oshTab = await options.page.$$(`xpath${oshXPath}`);
  return oshTab.length > 0;
}

function getPossibleLoginResults(page: Page): PossibleLoginResults {
  return {
    [LoginResults.Success]: [AFTER_LOGIN_BASE_URL, isLoggedIn],
    [LoginResults.InvalidPassword]: [async () => !!(await page.$(invalidPasswordSelector))],
    [LoginResults.ChangePassword]: [CHANGE_PASSWORD_URL],
  };
}

function getStartMoment(optionsStartDate: Date) {
  const defaultStartMoment = ilMoment().subtract(1, 'years');
  const startDate = optionsStartDate || defaultStartMoment.toDate();
  return ilMoment.max(defaultStartMoment, ilMoment(startDate));
}

async function getExtraTransactionDetails(
  page: Page,
  item: ScrapedTransaction,
  apiHeaders: Record<string, string>,
): Promise<MoreDetails> {
  try {
    debug('getExtraTransactionDetails, details available: %s', item.MC02ShowDetailsEZ === '1');
    if (item.MC02ShowDetailsEZ === '1') {
      const tarPeula = ilMoment(item.MC02PeulaTaaEZ);
      const tarErech = ilMoment(item.MC02ErehTaaEZ);

      const params = {
        inKodGorem: item.MC02KodGoremEZ,
        inAsmachta: item.MC02AsmahtaMekoritEZ,
        inSchum: item.MC02SchumEZ,
        inNakvanit: item.MC02KodGoremEZ,
        inSugTnua: item.MC02SugTnuaKaspitEZ,
        inAgid: item.MC02AgidEZ,
        inTarPeulaFormatted: tarPeula.format(DATE_FORMAT),
        inTarErechFormatted: (tarErech.year() > 2000 ? tarErech : tarPeula).format(DATE_FORMAT),
        inKodNose: item.MC02SeifMaralEZ,
        inKodTatNose: item.MC02NoseMaralEZ,
        inTransactionNumber: item.TransactionNumber,
      };

      const response = await fetchPostWithinPage<MoreDetailsResponse>(page, MORE_DETAILS_URL, params, apiHeaders);
      const details = response?.body.fields?.[0]?.[0]?.Records?.[0].Fields;
      debug('fetched %d transaction detail fields', Array.isArray(details) ? details.length : 0);
      if (Array.isArray(details) && details.length > 0) {
        const entries = details.map(record => [record.Label.trim(), record.Value.trim()]);
        return {
          entries: Object.fromEntries(entries),
          memo: entries
            .filter(([label]) => ['שם', 'מהות', 'חשבון'].some(key => label.startsWith(key)))
            .map(([label, value]) => `${label} ${value}`)
            .join(', '),
        };
      }
    }
  } catch (error) {
    debug('Error fetching extra transaction details:', error);
  }

  return {
    entries: {},
    memo: undefined,
  };
}

function createDataFromRequest(request: HTTPRequest, optionsStartDate: Date) {
  const data = JSON.parse(request.postData() || '{}');

  data.inFromDate = getStartMoment(optionsStartDate).format(DATE_FORMAT);
  data.inToDate = ilMoment().format(DATE_FORMAT);
  data.table.maxRow = MAX_ROWS_PER_REQUEST;

  return data;
}

function createHeadersFromRequest(request: HTTPRequest) {
  return {
    mizrahixsrftoken: request.headers().mizrahixsrftoken,
    'Content-Type': request.headers()['content-type'],
  };
}

function createTransactionRequestError(error: unknown): Error {
  if (error instanceof AggregateError) {
    const details = error.errors
      .map(innerError => (innerError instanceof Error ? innerError.message : String(innerError)))
      .join('; ');
    return new Error(`failed to capture Mizrahi transactions request: ${details || error.message}`);
  }
  return error instanceof Error ? error : new Error(String(error));
}

function getCompositeTransactionIdentifier(row: ScrapedTransaction): string {
  // The bank reuses an asmachta (MC02AsmahtaMekoritEZ) across unrelated transactions, and
  // TransactionNumber is neither always sent nor unique within an asmachta, so the asmachta on its
  // own does not identify a transaction. Compose the identifier from the other fields the bank
  // already sends for the row: its transaction date and its amount.
  // Every part comes from the response body, never from the scrape time or the row's position in
  // the response, so the same transaction yields the same identifier on every scrape.
  // This is opt-in ('mizrahi:compositeTransactionIdentifier') because it changes the identifier of
  // transactions that consumers have already imported.
  const transactionNumber = row.TransactionNumber ? String(row.TransactionNumber) : '0';
  const transactionDate = (row.MC02PeulaTaaEZ || '').replace(/\D/g, '');

  return `${row.MC02AsmahtaMekoritEZ}_${transactionNumber}_${transactionDate}_${row.MC02SchumEZ}`;
}

export function getTransactionIdentifier(
  row: ScrapedTransaction,
  compositeTransactionIdentifier: boolean = false,
): string | number | undefined {
  if (!row.MC02AsmahtaMekoritEZ) {
    return undefined;
  }
  if (compositeTransactionIdentifier) {
    return getCompositeTransactionIdentifier(row);
  }
  if (row.TransactionNumber && String(row.TransactionNumber) !== '1') {
    return `${row.MC02AsmahtaMekoritEZ}-${row.TransactionNumber}`;
  }
  return parseInt(row.MC02AsmahtaMekoritEZ, 10);
}

export async function convertTransactions(
  txns: ScrapedTransaction[] | null | undefined,
  getMoreDetails: (row: ScrapedTransaction) => Promise<MoreDetails>,
  pendingIfTodayTransaction: boolean = false,
  options?: ScraperOptions,
): Promise<Transaction[]> {
  const validRows = (txns ?? []).flatMap(row => {
    if (!row) {
      return [];
    }
    const txnDate = parseDateOrFallback(row.MC02PeulaTaaEZ, ilMoment.HTML5_FMT.DATETIME_LOCAL_SECONDS);
    return txnDate ? [{ row, txnDate }] : [];
  });

  return Promise.all(
    validRows.map(async ({ row, txnDate }) => {
      const moreDetails = await getMoreDetails(row);

      const result: Transaction = {
        type: TransactionTypes.Normal,
        identifier: getTransactionIdentifier(
          row,
          options?.optInFeatures?.includes('mizrahi:compositeTransactionIdentifier'),
        ),
        date: txnDate,
        processedDate: txnDate,
        originalAmount: row.MC02SchumEZ,
        originalCurrency: SHEKEL_CURRENCY,
        chargedAmount: row.MC02SchumEZ,
        description: row.MC02TnuaTeurEZ,
        memo: moreDetails?.memo,
        status:
          pendingIfTodayTransaction && row.IsTodayTransaction
            ? TransactionStatuses.Pending
            : TransactionStatuses.Completed,
      };

      if (options?.includeRawTransaction) {
        result.rawTransaction = getRawTransaction({
          ...row,
          additionalInformation: moreDetails.entries,
        });
      }

      return result;
    }),
  );
}

export function convertPendingRow(cells: string[]): Transaction | undefined {
  if (!Array.isArray(cells)) {
    return undefined;
  }
  const [dateStr, description, , creditStr, debitStr] = cells;
  const date = parseDateOrFallback(dateStr, 'DD/MM/YY');
  const debit = parseAmount(debitStr);
  const credit = parseAmount(creditStr);
  // Some rows render "0" in the unused column; prefer whichever column holds a non-zero amount.
  const amount = !Number.isNaN(debit) && debit !== 0 ? -debit : credit;

  if (!date || Number.isNaN(amount)) {
    debug(
      'Dropping pending transaction with unparsable date or amount. dateStr: %s, description: %s',
      dateStr,
      description,
    );
    return undefined;
  }

  return {
    type: TransactionTypes.Normal,
    date,
    processedDate: date,
    originalAmount: amount,
    originalCurrency: SHEKEL_CURRENCY,
    chargedAmount: amount,
    description,
    status: TransactionStatuses.Pending,
  };
}

async function extractPendingTransactions(page: Frame): Promise<Transaction[]> {
  const pendingTxn = await pageEvalAll<string[][]>(page, 'tr.rgRow, tr.rgAltRow', [], trs => {
    return trs.map(tr => Array.from(tr.querySelectorAll('td'), td => td.textContent || ''));
  });

  return (pendingTxn ?? []).flatMap(cells => {
    const txn = convertPendingRow(cells);
    return txn ? [txn] : [];
  });
}

async function postLogin(page: Page) {
  await Promise.race([
    waitUntilElementFound(page, afterLoginSelector),
    waitUntilElementFound(page, invalidPasswordSelector),
    waitForUrl(page, CHANGE_PASSWORD_URL),
  ]);
}

export async function getOpenPickerAccountsCount(page: Page): Promise<number> {
  await page.waitForSelector(accountDropDownItemSelector, { timeout: 30000 });
  return (await page.$$(accountDropDownItemSelector)).length;
}

export async function selectAccountFromPicker(page: Page, index: number): Promise<void> {
  const items = await page.$$(accountDropDownItemSelector);
  if (items.length === 0) {
    await page.waitForSelector('#dropdownBasic, .item', { timeout: 30000 });
    await page.$eval('#dropdownBasic, .item', el => (el as HTMLElement).click());
    await page.waitForSelector(accountDropDownItemSelector, { timeout: 30000 });
  }
  await page.$eval(`${accountDropDownItemSelector}:nth-child(${index + 1})`, el => (el as HTMLElement).click());
}

export async function scrapeAccounts(
  numOfAccounts: number,
  selectAccount: (index: number) => Promise<void>,
  fetchAccount: (index: number) => Promise<TransactionsAccount[]>,
): Promise<{ accounts: TransactionsAccount[]; errors: string[] }> {
  const indices = Array.from({ length: numOfAccounts }, (_, index) => index);
  return scrapeAccountsHelper(
    indices,
    async index => {
      await selectAccount(index);
      return fetchAccount(index);
    },
    {
      label: (_item, index) => `account #${index + 1}`,
      debugName: 'mizrahi',
    },
  );
}

type ScraperSpecificCredentials = { username: string; password: string };

class MizrahiScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  getLoginOptions(credentials: ScraperSpecificCredentials) {
    return {
      loginUrl: LOGIN_URL,
      fields: createLoginFields(credentials),
      submitButtonSelector,
      checkReadiness: async () => waitUntilElementDisappear(this.page, loginSpinnerSelector),
      postAction: async () => postLogin(this.page),
      possibleResults: getPossibleLoginResults(this.page),
    };
  }

  async fetchData() {
    await this.page.$eval('#dropdownBasic, .item', el => (el as HTMLElement).click());
    const numOfAccounts = await getOpenPickerAccountsCount(this.page);

    const { accounts, errors } = await scrapeAccounts(
      numOfAccounts,
      index => selectAccountFromPicker(this.page, index),
      async () => [await this.fetchAccount()],
    );

    if (accounts.length === 0 && errors.length > 0) {
      return {
        success: false,
        errorType: ScraperErrorTypes.Generic,
        errorMessage: errors.join('; '),
      };
    }

    return {
      success: true,
      accounts,
    };
  }

  private async getPendingTransactions(): Promise<Transaction[]> {
    const pendingTransactionsLink = await this.page.$(`a[href*="${PENDING_TRANSACTIONS_PAGE}"]`);
    if (!pendingTransactionsLink) {
      debug('pending transactions link not found, skipping');
      return [];
    }
    await pendingTransactionsLink.click();
    const frame = await waitUntilIframeFound(this.page, f => f.url().includes(PENDING_TRANSACTIONS_IFRAME));
    const isPending = await waitUntilElementFound(frame, pendingTrxIdentifierId)
      .then(() => true)
      .catch(() => false);
    if (!isPending) {
      return [];
    }

    const pendingTxn = await extractPendingTransactions(frame);
    return pendingTxn;
  }

  private async fetchAccount() {
    await this.page.waitForSelector(`a[href*="${OSH_PAGE}"]`);
    await this.page.$eval(`a[href*="${OSH_PAGE}"]`, el => (el as HTMLElement).click());
    await waitUntilElementFound(this.page, `a[href*="${TRANSACTIONS_PAGE}"]`);
    // The click fires the transactions XHR. Register the request listener(s) before clicking so a fast
    // response cannot win the race against the listener setup.
    const pendingTransactionRequests = TRANSACTIONS_REQUEST_URLS.map(url =>
      this.page.waitForRequest(url, { timeout: TRANSACTIONS_REQUEST_TIMEOUT_MS }).then(request => ({ url, request })),
    );
    pendingTransactionRequests.forEach(requestPromise => {
      requestPromise.catch(() => {});
    });

    await this.page.$eval(`a[href*="${TRANSACTIONS_PAGE}"]`, el => (el as HTMLElement).click());

    const accountNumberElement = await this.page.$('#dropdownBasic b span');
    const accountNumberHandle = await accountNumberElement?.getProperty('title');
    const accountNumber = (await accountNumberHandle?.jsonValue()) as string;
    if (!accountNumber) {
      throw new Error('Account number not found');
    }

    const { url: requestUrl, request } = await Promise.any(pendingTransactionRequests).catch((error: unknown) => {
      throw createTransactionRequestError(error);
    });
    const apiHeaders = createHeadersFromRequest(request);
    const response = await fetchPostWithinPage<ScrapedTransactionsResult>(
      this.page,
      requestUrl,
      createDataFromRequest(request, this.options.startDate),
      apiHeaders,
    );

    if (!response || response.header?.success === false) {
      throw new Error(`Error fetching transaction. Response message: ${response?.header?.messages?.[0]?.text ?? ''}`);
    }

    const rows = response.body?.table?.rows;
    const relevantRows = Array.isArray(rows) ? rows.filter(row => row?.RecTypeSpecified) : [];
    const oshTxn = await convertTransactions(
      relevantRows,
      this.options.additionalTransactionInformation
        ? row => getExtraTransactionDetails(this.page, row, apiHeaders)
        : () => Promise.resolve({ entries: {}, memo: undefined }),
      this.options.optInFeatures?.includes('mizrahi:pendingIfTodayTransaction'),
      this.options,
    );

    oshTxn
      .filter(txn => this.shouldMarkAsPending(txn))
      .forEach(txn => {
        txn.status = TransactionStatuses.Pending;
      });

    // workaround for a bug which the bank's API returns transactions before the requested start date
    const startMoment = getStartMoment(this.options.startDate);
    const oshTxnAfterStartDate = oshTxn.filter(txn => ilMoment(txn.date).isSameOrAfter(startMoment));

    const pendingTxn = await this.getPendingTransactions();
    const allTxn = oshTxnAfterStartDate.concat(pendingTxn);
    const balance = parseAmount(response.body?.fields?.Yitra);

    return {
      accountNumber,
      txns: allTxn,
      balance: Number.isNaN(balance) ? undefined : balance,
    };
  }

  private shouldMarkAsPending(txn: Transaction): boolean {
    if (this.options.optInFeatures?.includes('mizrahi:pendingIfNoIdentifier') && !txn.identifier) {
      debug(`Marking transaction '${txn.description}' as pending due to no identifier.`);
      return true;
    }

    if (
      this.options.optInFeatures?.includes('mizrahi:pendingIfHasGenericDescription') &&
      genericDescriptions.includes(txn.description)
    ) {
      debug(`Marking transaction '${txn.description}' as pending due to generic description.`);
      return true;
    }

    return false;
  }
}

export default MizrahiScraper;
