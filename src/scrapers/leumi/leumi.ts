import moment, { type Moment } from 'moment';
import { type Page } from 'puppeteer';
import { SHEKEL_CURRENCY } from '../../constants';
import { getDebug } from '../../helpers/debug';
import { clickButton, fillInput, pageEvalAll, waitUntilElementFound } from '../../helpers/elements-interactions';
import { fetchGetWithinPage } from '../../helpers/fetch';
import { getRawTransaction } from '../../helpers/transactions';
import { waitForNavigation } from '../../helpers/navigation';
import { TransactionStatuses, TransactionTypes, type Transaction, type TransactionsAccount } from '../../transactions';
import { BaseScraperWithBrowser, LoginResults, type LoginOptions } from '../base-scraper-with-browser';
import { type ScraperOptions, type ScraperScrapingResult } from '../interface';
import { fetchForeignCurrencyAccounts } from './leumi-forex';

const debug = getDebug('leumi');
const BASE_URL = 'https://hb2.bankleumi.co.il';
const LOGIN_URL = 'https://www.leumi.co.il/he';
const TRANSACTIONS_ROUTE = '#/ts/BusinessAccountTrx';
const TRANSACTIONS_URL = `${BASE_URL}/eBanking/SO/SPA.aspx${TRANSACTIONS_ROUTE}?WidgetPar=1`;
const FILTERED_TRANSACTIONS_URL = `${BASE_URL}/ChannelWCF/Broker.svc/ProcessRequest?moduleName=UC_SO_27_GetBusinessAccountTrx`;
const SAVINGS_URL = `${BASE_URL}/uiapiproxy/v1/digital-retails/mobile/accounts/1/Deposits?operationList=true`;

const DATE_FORMAT = 'DD.MM.YY';
const ACCOUNT_BLOCKED_MSG = 'המנוי חסום';
const INVALID_PASSWORD_MSG = 'אחד או יותר מפרטי ההזדהות שמסרת שגויים. ניתן לנסות שוב';
const CHANGE_PASSWORD_MODAL_SELECTOR = 'form input[name="newPwd"]';
const ADVANCED_SEARCH_SELECTOR = 'button[title="חיפוש מתקדם"]';
const OPEN_TRANSACTIONS_ATTEMPTS = 3;
const OPEN_TRANSACTIONS_TIMEOUT = 20000;

interface SavingsDepositItem {
  index: string;
  depositId: string;
  depositIndex: number;
  depositSourceId: string;
  type: number;
  displayName: string;
  productName: string;
  friendlyAccountName: string;
  deepLink: string;
  isForeclosed: boolean;
  asOfDate: string;
  createDate: string;
  exitPointDate: string;
  currentBalance: number;
  initialAmount: number | null;
  installmentsSavingFlag: boolean;
  marginRate: string;
  productInterestType: string | null;
  productLinkageType: string | null;
  sourceSystem: string;
  depositNumber: string;
  relatedAccountNumber: string;
  withdrawalRequestText: string | null;
  WithdrawalAvailableFrequency: string | null;
  depositOperationsItems: any[];
}

interface SavingsAccountData {
  totalDepositsAndSavingsBalance: number;
  previousBusinessDayDate: string;
  depositsAndSavingsItems: SavingsDepositItem[];
  operationsItemsTotal: string;
  operationsListItems: any[];
}

function getPossibleLoginResults() {
  const urls: LoginOptions['possibleResults'] = {
    [LoginResults.Success]: [/ebanking\/SO\/SPA.aspx/i],
    [LoginResults.InvalidPassword]: [
      async options => {
        if (!options || !options.page) {
          throw new Error('missing page options argument');
        }
        const errorMessage = await pageEvalAll(options.page, 'svg#Capa_1', '', element => {
          return (element[0]?.parentElement?.children[1] as HTMLDivElement)?.innerText;
        });

        return errorMessage?.startsWith(INVALID_PASSWORD_MSG);
      },
    ],
    [LoginResults.AccountBlocked]: [
      // NOTICE - might not be relevant starting the Leumi re-design during 2022 Sep
      async options => {
        if (!options || !options.page) {
          throw new Error('missing page options argument');
        }
        const errorMessage = await pageEvalAll(options.page, '.errHeader', '', label => {
          return (label[0] as HTMLElement)?.innerText;
        });

        return errorMessage?.startsWith(ACCOUNT_BLOCKED_MSG);
      },
    ],
    [LoginResults.ChangePassword]: [
      async options => {
        if (!options || !options.page) {
          throw new Error('missing page options argument');
        }
        return !!(await options.page.$(CHANGE_PASSWORD_MODAL_SELECTOR));
      },
    ],
  };
  return urls;
}

function createLoginFields(credentials: ScraperSpecificCredentials) {
  return [
    { selector: 'input[placeholder="שם משתמש"]', value: credentials.username },
    { selector: 'input[placeholder="סיסמה"]', value: credentials.password },
  ];
}

function extractTransactionsFromPage(
  transactions: any[],
  status: TransactionStatuses,
  options?: ScraperOptions,
): Transaction[] {
  if (transactions === null || transactions.length === 0) {
    return [];
  }

  const result: Transaction[] = transactions.map(rawTransaction => {
    const date = moment(rawTransaction.DateUTC).milliseconds(0).toISOString();
    const newTransaction: Transaction = {
      status,
      type: TransactionTypes.Normal,
      date,
      processedDate: date,
      description: rawTransaction.Description || '',
      identifier: rawTransaction.ReferenceNumberLong,
      memo: rawTransaction.AdditionalData || '',
      originalCurrency: SHEKEL_CURRENCY,
      chargedAmount: rawTransaction.Amount,
      originalAmount: rawTransaction.Amount,
    };

    if (options?.includeRawTransaction) {
      newTransaction.rawTransaction = getRawTransaction(rawTransaction);
    }

    return newTransaction;
  });

  return result;
}

function hangProcess(timeout: number) {
  return new Promise<void>(resolve => {
    setTimeout(() => {
      resolve();
    }, timeout);
  });
}

async function clickByXPath(page: Page, xpath: string): Promise<void> {
  await page.waitForSelector(xpath, { timeout: 30000, visible: true });
  const elm = await page.$$(xpath);
  await elm[0].click();
}

function removeSpecialCharacters(str: string): string {
  return str.replace(/[^0-9/-]/g, '');
}

async function fetchTransactionsForAccount(
  page: Page,
  startDate: Moment,
  accountId: string,
  options: ScraperOptions,
): Promise<TransactionsAccount> {
  // DEVELOPER NOTICE the account number received from the server is being altered at
  // runtime for some accounts after 1-2 seconds so we need to hang the process for a short while.
  await hangProcess(4000);

  await waitUntilElementFound(page, ADVANCED_SEARCH_SELECTOR, true);
  await clickButton(page, ADVANCED_SEARCH_SELECTOR);
  await waitUntilElementFound(page, 'bll-radio-button', true);
  await clickButton(page, 'bll-radio-button:not([checked])');

  await waitUntilElementFound(page, 'input[formcontrolname="txtInputFrom"]', true);

  await fillInput(page, 'input[formcontrolname="txtInputFrom"]', startDate.format(DATE_FORMAT));

  // we must blur the from control otherwise the search will use the previous value
  await page.focus("button[aria-label='סנן']");

  await clickButton(page, "button[aria-label='סנן']");
  const finalResponse = await page.waitForResponse(response => {
    return response.url() === FILTERED_TRANSACTIONS_URL && response.request().method() === 'POST';
  });

  const responseJson: any = await finalResponse.json();

  const accountNumber = accountId.replace('/', '_').replace(/[^\d-_]/g, '');

  const response = JSON.parse(responseJson.jsonResp);

  const pendingTransactions = response.TodayTransactionsItems;
  const transactions = response.HistoryTransactionsItems;
  const balance = response.BalanceDisplay ? parseFloat(response.BalanceDisplay) : undefined;

  const pendingTxns = extractTransactionsFromPage(pendingTransactions, TransactionStatuses.Pending, options);
  const completedTxns = extractTransactionsFromPage(transactions, TransactionStatuses.Completed, options);
  const txns = [...pendingTxns, ...completedTxns];

  return {
    accountNumber,
    balance,
    txns,
  };
}

/**
 * Opens the transactions page and makes sure that it did open.
 *
 * Login lands on the same single-page app, so going to the transactions page only changes the hash of
 * the URL. An app that is still starting can miss that change and stay on an empty home page. Reloading
 * makes it start on the requested page, within the same session and without another login.
 *
 * A failed navigation or reload counts as a failed attempt too, so it is retried like a missing button.
 * In the worst case this takes 3 attempts of up to 20 seconds each to wait for the button, about a minute,
 * plus the time the navigations and reloads take, before it gives up.
 */
export async function openTransactionsPage(scraper: Pick<LeumiScraper, 'navigateTo'>, page: Page): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= OPEN_TRANSACTIONS_ATTEMPTS; attempt += 1) {
    try {
      await scraper.navigateTo(TRANSACTIONS_URL);
      if (attempt > 1) {
        await page.reload({ waitUntil: 'load' });
      }
      await waitUntilElementFound(page, ADVANCED_SEARCH_SELECTOR, true, OPEN_TRANSACTIONS_TIMEOUT);
      return;
    } catch (error) {
      lastError = error;
      debug('transactions page did not open on attempt %d of %d: %s', attempt, OPEN_TRANSACTIONS_ATTEMPTS, error);
    }
  }

  const { pathname, hash } = new URL(page.url());
  if (!hash.startsWith(TRANSACTIONS_ROUTE)) {
    throw new Error(`The transactions page did not open, the site stayed on ${pathname}${hash.split('?')[0]}`, {
      cause: lastError,
    });
  }
}

async function fetchRegularAccounts(
  scraper: LeumiScraper,
  page: Page,
  startDate: Moment,
  options: ScraperOptions,
): Promise<TransactionsAccount[]> {
  await openTransactionsPage(scraper, page);
  return fetchTransactions(page, startDate, options);
}

async function getSavingsAccounts(page: Page, accountId: string): Promise<TransactionsAccount[]> {
  debug('========== FETCHING SAVINGS ACCOUNTS ==========');
  debug('Account: %s', accountId);

  const accounts: TransactionsAccount[] = [];

  try {
    debug('Trying savings URL: %s', SAVINGS_URL);

    const savingsData = await fetchGetWithinPage<SavingsAccountData>(page, SAVINGS_URL);
    if (!savingsData || !savingsData.depositsAndSavingsItems || savingsData.depositsAndSavingsItems.length === 0) {
      debug('No savings accounts found for account %s', accountId);
      return [];
    }
    debug('✓ Found %d savings deposits', savingsData.depositsAndSavingsItems.length);

    // Create a separate account for each individual deposit
    for (const deposit of savingsData.depositsAndSavingsItems) {
      const balance = deposit.currentBalance;
      const savingsAccountNumber = `${accountId}-${deposit.depositId}`;

      accounts.push({
        accountNumber: savingsAccountNumber,
        savingsAccount: true,
        balance,
        txns: [],
      });

      debug(
        'Added savings account %s with balance %s (product: %s)',
        savingsAccountNumber,
        balance,
        deposit.productName,
      );
    }
  } catch (error) {
    debug('  - Error fetching savings accounts: %s', error);
  }

  debug('Returning %d savings accounts', accounts.length);
  return accounts;
}

async function fetchTransactions(
  page: Page,
  startDate: Moment,
  options: ScraperOptions,
): Promise<TransactionsAccount[]> {
  const accounts: TransactionsAccount[] = [];

  // DEVELOPER NOTICE the account number received from the server is being altered at
  // runtime for some accounts after 1-2 seconds so we need to hang the process for a short while.
  await hangProcess(4000);

  const accountsIds = (await page.evaluate(() =>
    Array.from(document.querySelectorAll('app-masked-number-combo span.display-number-li'), e => e.textContent),
  )) as string[];

  // due to a bug, the altered value might include undesired signs like & that should be removed

  if (!accountsIds.length) {
    throw new Error('Failed to extract or parse the account number');
  }

  for (const accountId of accountsIds) {
    if (accountsIds.length > 1) {
      // get list of accounts and check accountId
      await clickByXPath(page, 'xpath///*[contains(@class, "number") and contains(@class, "combo-inner")]');
      await clickByXPath(page, `xpath///span[contains(text(), '${accountId}')]`);
    }

    accounts.push(await fetchTransactionsForAccount(page, startDate, removeSpecialCharacters(accountId), options));
  }

  return accounts;
}

async function fetchSavingsAccounts(
  page: Page,
  regularAccounts: TransactionsAccount[],
): Promise<TransactionsAccount[]> {
  const allSavingsAccounts: TransactionsAccount[] = [];
  const regularAccountCount = regularAccounts.length;

  for (let i = 0; i < regularAccountCount; i++) {
    try {
      const savingsAccounts = await getSavingsAccounts(page, regularAccounts[i].accountNumber);
      allSavingsAccounts.push(...savingsAccounts);
      debug('Added %d savings accounts to results', savingsAccounts.length);
    } catch (error) {
      debug('Error fetching savings accounts for %s: %s', regularAccounts[i].accountNumber, error);
    }
  }

  return allSavingsAccounts;
}

async function navigateToLogin(page: Page): Promise<void> {
  debug('navigating directly to login page');
  await page.goto('https://hb2.bankleumi.co.il/authenticate/logon');
  debug('waiting for page to be loaded (networkidle2)');
  await waitForNavigation(page, { waitUntil: 'networkidle2' });
  debug('waiting for components of login to enter credentials');
  await Promise.all([
    waitUntilElementFound(page, 'input[placeholder="שם משתמש"]', true),
    waitUntilElementFound(page, 'input[placeholder="סיסמה"]', true),
    waitUntilElementFound(page, 'button[type="submit"]', true),
  ]);
}

async function waitForPostLogin(page: Page): Promise<void> {
  await Promise.race([
    waitUntilElementFound(page, 'a[title="דלג לחשבון"]', true, 60000),
    waitUntilElementFound(page, 'div.main-content', false, 60000),
    page.waitForSelector(`xpath//div[contains(string(),"${INVALID_PASSWORD_MSG}")]`),
    waitUntilElementFound(page, CHANGE_PASSWORD_MODAL_SELECTOR, true, 60000),
  ]);
}

type ScraperSpecificCredentials = { username: string; password: string };

class LeumiScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  getLoginOptions(credentials: ScraperSpecificCredentials) {
    return {
      loginUrl: LOGIN_URL,
      fields: createLoginFields(credentials),
      submitButtonSelector: "button[type='submit']",
      checkReadiness: async () => navigateToLogin(this.page),
      postAction: async () => waitForPostLogin(this.page),
      possibleResults: getPossibleLoginResults(),
    };
  }

  async fetchData(): Promise<ScraperScrapingResult> {
    const minimumStartMoment = moment().subtract(3, 'years').add(1, 'day');
    const defaultStartMoment = moment().subtract(1, 'years').add(1, 'day');
    const startDate = this.options.startDate || defaultStartMoment.toDate();
    const startMoment = moment.max(minimumStartMoment, moment(startDate));

    const accounts = await fetchRegularAccounts(this, this.page, startMoment, this.options);
    const savingsAccounts = await fetchSavingsAccounts(this.page, accounts);
    accounts.push(...savingsAccounts);

    const foreignCurrencyAccounts = await fetchForeignCurrencyAccounts(this.page, startMoment, this.options);
    accounts.push(...foreignCurrencyAccounts);

    return {
      success: true,
      accounts,
    };
  }
}

export default LeumiScraper;
