import { ilMoment, safeMoment, type Moment } from '../../helpers/dates';
import { type Page } from 'puppeteer';
import { SHEKEL_CURRENCY } from '../../constants';
import { getDebug, maskIdentifier } from '../../helpers/debug';
import { clickButton, fillInput, pageEvalAll, waitUntilElementFound } from '../../helpers/elements-interactions';
import { fetchGetWithinPage } from '../../helpers/fetch';
import { scrapeAccounts as scrapeAccountsHelper } from '../../helpers/scrape-accounts';
import { getRawTransaction } from '../../helpers/transactions';
import { waitForNavigation } from '../../helpers/navigation';
import { xpathTextLiteral } from '../../helpers/xpath';
import { TransactionStatuses, TransactionTypes, type Transaction, type TransactionsAccount } from '../../transactions';
import { BaseScraperWithBrowser, LoginResults, type LoginOptions } from '../base-scraper-with-browser';
import { type ScraperOptions, type ScraperScrapingResult } from '../interface';
import { fetchForeignCurrencyAccounts, parseForeignAmount } from './leumi-forex';

const debug = getDebug('leumi');
const BASE_URL = 'https://hb2.bankleumi.co.il';
const LOGIN_URL = `${BASE_URL}/authenticate/logon`;
const ACCOUNT_NUMBER_SELECTOR = 'app-masked-number-combo span.display-number-li';
const TRANSACTIONS_ROUTE = '#/ts/BusinessAccountTrx';
const TRANSACTIONS_URL = `${BASE_URL}/eBanking/SO/SPA.aspx${TRANSACTIONS_ROUTE}?WidgetPar=1`;
const FILTERED_TRANSACTIONS_URL = `${BASE_URL}/ChannelWCF/Broker.svc/ProcessRequest?moduleName=UC_SO_27_GetBusinessAccountTrx`;
const SAVINGS_URL = `${BASE_URL}/uiapiproxy/v1/digital-retails/mobile/accounts/1/Deposits?operationList=true`;

const DATE_FORMAT = 'DD.MM.YY';
const ACCOUNT_BLOCKED_MSG = 'המנוי חסום';
const INVALID_PASSWORD_MSG = 'אחד או יותר מפרטי ההזדהות';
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
        // The legacy svg#Capa_1 icon anchor no longer exists on the redesigned logon page;
        // detect the stable invalid-credentials phrasing anywhere in the page text.
        const bodyText = await options.page.evaluate(() => document.body?.innerText ?? '');
        return bodyText.includes(INVALID_PASSWORD_MSG);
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

export function parseLeumiBalance(balanceDisplay?: string | number | null): number | undefined {
  if (balanceDisplay === undefined || balanceDisplay === null || balanceDisplay === '') {
    return undefined;
  }
  if (typeof balanceDisplay === 'number') {
    return Number.isFinite(balanceDisplay) ? balanceDisplay : undefined;
  }
  return parseForeignAmount(balanceDisplay);
}

export function extractTransactionsFromPage(
  transactions: any[],
  status: TransactionStatuses,
  options?: ScraperOptions,
): Transaction[] {
  if (!transactions?.length) {
    return [];
  }

  const result: Transaction[] = transactions.flatMap(rawTransaction => {
    if (!rawTransaction) {
      return [];
    }
    const dateMoment = safeMoment(rawTransaction.DateUTC);
    if (!dateMoment) {
      return [];
    }
    const date = dateMoment.milliseconds(0).toISOString();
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

    return [newTransaction];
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
  const balance = parseLeumiBalance(response.BalanceDisplay);

  const pendingTxns = extractTransactionsFromPage(pendingTransactions, TransactionStatuses.Pending, options);
  const completedTxns = extractTransactionsFromPage(transactions, TransactionStatuses.Completed, options);
  const txns = [...pendingTxns, ...completedTxns];

  return {
    accountNumber,
    balance,
    txns,
  };
}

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

export async function getSavingsAccounts(page: Page, accountId: string): Promise<TransactionsAccount[]> {
  debug('========== FETCHING SAVINGS ACCOUNTS ==========');
  debug('Account: %s', maskIdentifier(accountId));

  const accounts: TransactionsAccount[] = [];

  try {
    debug('Trying savings URL: %s', SAVINGS_URL);

    const savingsData = await fetchGetWithinPage<SavingsAccountData>(page, SAVINGS_URL);
    if (!savingsData || !savingsData.depositsAndSavingsItems || savingsData.depositsAndSavingsItems.length === 0) {
      debug('No savings accounts found for account %s', maskIdentifier(accountId));
      return [];
    }
    debug('✓ Found %d savings deposits', savingsData.depositsAndSavingsItems.length);

    // Create a separate account for each individual deposit
    for (const deposit of savingsData.depositsAndSavingsItems.filter(Boolean)) {
      const balance = deposit.currentBalance;
      const savingsAccountNumber = `${accountId}-${deposit.depositId}`;

      accounts.push({
        accountNumber: savingsAccountNumber,
        savingsAccount: true,
        balance,
        txns: [],
      });

      debug('Added savings account %s (product: %s)', maskIdentifier(savingsAccountNumber), deposit.productName);
    }
  } catch (error) {
    debug('  - Error fetching savings accounts: %s', error);
  }

  debug('Returning %d savings accounts', accounts.length);
  return accounts;
}

export function normalizeAccountIds(ids: (string | null | undefined)[]): string[] {
  return ids.map(id => id?.trim() ?? '').filter(Boolean);
}

export async function scrapeAccounts<T>(
  accountsIds: string[],
  selectAccount: (accountId: string) => Promise<void>,
  fetchAccount: (accountId: string) => Promise<T>,
): Promise<{ accounts: T[]; errors: string[] }> {
  return scrapeAccountsHelper(
    accountsIds,
    async accountId => {
      await selectAccount(accountId);
      return fetchAccount(accountId);
    },
    { debugName: 'leumi', label: accountId => maskIdentifier(accountId) },
  );
}

async function fetchTransactions(
  page: Page,
  startDate: Moment,
  options: ScraperOptions,
): Promise<TransactionsAccount[]> {
  // The transactions page is reached through a hash change on the SPA, so navigation resolves before the
  // account selector is rendered. Wait for it instead of failing with "Failed to extract or parse the account number".
  try {
    await waitUntilElementFound(page, ACCOUNT_NUMBER_SELECTOR, false, 30000);
  } catch {
    debug('account number selector was not rendered within 30 seconds');
  }

  // DEVELOPER NOTICE the account number received from the server is being altered at
  // runtime for some accounts after 1-2 seconds so we need to hang the process for a short while.
  await hangProcess(4000);

  const rawAccountsIds = await page.evaluate(
    selector => Array.from(document.querySelectorAll(selector), e => e.textContent),
    ACCOUNT_NUMBER_SELECTOR,
  );
  const accountsIds = normalizeAccountIds(rawAccountsIds);

  // due to a bug, the altered value might include undesired signs like & that should be removed

  if (!accountsIds.length) {
    throw new Error('Failed to extract or parse the account number');
  }

  const { accounts, errors } = await scrapeAccounts(
    accountsIds,
    async accountId => {
      if (accountsIds.length > 1) {
        // get list of accounts and check accountId
        await clickByXPath(page, 'xpath///*[contains(@class, "number") and contains(@class, "combo-inner")]');
        await clickByXPath(page, `xpath///span[contains(text(), ${xpathTextLiteral(accountId)})]`);
      }
    },
    accountId => fetchTransactionsForAccount(page, startDate, removeSpecialCharacters(accountId), options),
  );
  if (accounts.length === 0 && errors.length > 0) {
    throw new Error(errors[0]);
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
      debug('Error fetching savings accounts for %s: %s', maskIdentifier(regularAccounts[i].accountNumber), error);
    }
  }

  return allSavingsAccounts;
}

async function navigateToLogin(page: Page): Promise<void> {
  debug('navigating directly to login page');
  await page.goto(LOGIN_URL);
  debug('waiting for page to be loaded (networkidle2)');
  await waitForNavigation(page, { waitUntil: 'networkidle2' });
  debug('waiting for components of login to enter credentials');
  await Promise.all([
    waitUntilElementFound(page, 'input[placeholder="שם משתמש"]', true),
    waitUntilElementFound(page, 'input[placeholder="סיסמה"]', true),
    waitUntilElementFound(page, 'button[type="submit"]', true),
  ]);
}

export async function waitForPostLogin(page: Page): Promise<void> {
  await Promise.race([
    waitUntilElementFound(page, 'a[title="דלג לחשבון"]', true, 60000),
    waitUntilElementFound(page, 'div.main-content', false, 60000),
    page.waitForSelector(`xpath///div[contains(string(),"${INVALID_PASSWORD_MSG}")]`),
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
    const minimumStartMoment = ilMoment().subtract(3, 'years').add(1, 'day');
    const defaultStartMoment = ilMoment().subtract(1, 'years').add(1, 'day');
    const startDate = this.options.startDate || defaultStartMoment.toDate();
    const startMoment = ilMoment.max(minimumStartMoment, ilMoment(startDate));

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
