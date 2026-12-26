import { parseDateOrFallback, ilMoment, type Moment } from '../helpers/dates';
import { type Page } from 'puppeteer';
import { SHEKEL_CURRENCY } from '../constants';
import { parseAmount } from '../helpers/amounts';
import { maskIdentifier } from '../helpers/debug';
import {
  clickButton,
  elementPresentOnPage,
  pageEvalAll,
  waitUntilElementDisappear,
  waitUntilElementFound,
} from '../helpers/elements-interactions';
import { waitForNavigation } from '../helpers/navigation';
import { getRawTransaction } from '../helpers/transactions';
import { TransactionStatuses, TransactionTypes, type Transaction, type TransactionsAccount } from '../transactions';
import { BaseScraperWithBrowser, LoginResults, type PossibleLoginResults } from './base-scraper-with-browser';
import { type ScraperOptions } from './interface';

const LOGIN_URL = 'https://login.yahav.co.il/login/';
const BASE_URL = 'https://digital.yahav.co.il/BaNCSDigitalUI/app/index.html#/';
const INVALID_DETAILS_SELECTOR = '.ui-dialog-buttons';
const OLD_LOGIN_FIELD_SELECTOR = 'input#ef_req_parameter_old_credential';
const BASE_WELCOME_URL = `${BASE_URL}main/home`;

const PORTFOLIO_FORM = 'form[name="formPortfolioSelect"]';
const ACCOUNT_ID_SELECTOR_SINGLE = 'span.portfolio-value';
const ACCOUNT_ID_SELECTOR_MULTI = `${PORTFOLIO_FORM} .selected-item-top`;
const PORTFOLIO_OPTION_SELECTOR = `${PORTFOLIO_FORM} .drop-down-item-list li.drop-down-item`;
const ACCOUNT_DETAILS_SELECTOR = '.account-details';
// On /main/home the assets chart legend has one entry per asset type; "ilsaccounts" is the checking (עו"ש) balance.
// (The ".current-account-details" value on the statements page is the daily-deposit balance, not the checking one.)
const CHECKING_BALANCE_SELECTOR = '#___ilsaccounts___ .legend-value';
const DATE_FORMAT = 'DD/MM/YYYY';

const USER_ELEM = '#username';
const PASSWD_ELEM = '#password';
const NATIONALID_ELEM = '#pinno';
const SUBMIT_LOGIN_SELECTOR = '.btn';

interface ScrapedTransaction {
  credit: string;
  debit: string;
  date: string;
  reference?: string;
  description: string;
  memo: string;
  status: TransactionStatuses;
}

function getPossibleLoginResults(page: Page): PossibleLoginResults {
  // checkout file `base-scraper-with-browser.ts` for available result types
  const urls: PossibleLoginResults = {};
  urls[LoginResults.Success] = [`${BASE_WELCOME_URL}`];
  urls[LoginResults.InvalidPassword] = [
    async () => {
      return elementPresentOnPage(page, `${INVALID_DETAILS_SELECTOR}`);
    },
  ];

  urls[LoginResults.ChangePassword] = [
    async () => {
      return elementPresentOnPage(page, OLD_LOGIN_FIELD_SELECTOR);
    },
  ];

  return urls;
}

function getTxnAmount(txn: ScrapedTransaction) {
  const credit = parseAmount(txn.credit);
  const debit = parseAmount(txn.debit);
  return (Number.isNaN(credit) ? 0 : credit) - (Number.isNaN(debit) ? 0 : debit);
}

type TransactionsTr = { id: string; innerDivs: string[] };

export function convertTransactions(txns: ScrapedTransaction[], options?: ScraperOptions): Transaction[] {
  return txns.flatMap(txn => {
    if (!txn) {
      return [];
    }
    const convertedDate = parseDateOrFallback(txn.date, DATE_FORMAT);
    if (!convertedDate) {
      return [];
    }
    const convertedAmount = getTxnAmount(txn);
    const result: Transaction = {
      type: TransactionTypes.Normal,
      identifier: txn.reference ? parseInt(txn.reference, 10) : undefined,
      date: convertedDate,
      processedDate: convertedDate,
      originalAmount: convertedAmount,
      originalCurrency: SHEKEL_CURRENCY,
      chargedAmount: convertedAmount,
      status: txn.status,
      description: txn.description,
      memo: txn.memo,
    };

    if (options?.includeRawTransaction) {
      result.rawTransaction = getRawTransaction(txn);
    }

    return [result];
  });
}

export function handleTransactionRow(txns: ScrapedTransaction[], txnRow: TransactionsTr) {
  const div = txnRow?.innerDivs;
  if (!Array.isArray(div) || div.length < 6) {
    return;
  }

  // Remove anything except digits.
  const regex = /\D+/gm;

  const tx: ScrapedTransaction = {
    date: div[1] ?? '',
    reference: (div[2] ?? '').replace(regex, ''),
    memo: '',
    description: div[3] ?? '',
    debit: div[4] ?? '',
    credit: div[5] ?? '',
    status: TransactionStatuses.Completed,
  };

  txns.push(tx);
}

async function getAccountTransactions(page: Page, options?: ScraperOptions): Promise<Transaction[]> {
  // Wait for transactions.
  await waitUntilElementFound(page, '.under-line-txn-table-header', true);

  const txns: ScrapedTransaction[] = [];
  const transactionsDivs = await pageEvalAll<TransactionsTr[]>(
    page,
    '.list-item-holder .entire-content-ctr',
    [],
    divs => {
      return (divs as HTMLElement[]).map(div => ({
        id: div.getAttribute('id') || '',
        innerDivs: Array.from(div.getElementsByTagName('div')).map(el => (el as HTMLElement).innerText),
      }));
    },
  );

  for (const txnRow of transactionsDivs) {
    handleTransactionRow(txns, txnRow);
  }

  return convertTransactions(txns, options);
}

// All datepicker selectors are scoped to the "from date" control to avoid ambiguity with the "to date" picker.
const FROM_PICKER = 'date-picker-access[btn-label="from"]';

async function searchByDates(page: Page, startDate: Moment) {
  await waitUntilElementFound(page, `${FROM_PICKER} a.datepicker-button`, true);
  await clickButton(page, `${FROM_PICKER} a.datepicker-button`);
  await waitUntilElementFound(page, `${FROM_PICKER} .datepicker-calendar`, true);

  // Read the input value (set by ng-value/textToDateFilter, always DD/MM/YYYY) to determine which
  // month the calendar opened on — avoids parsing the header text which renders in the account's locale.
  const inputValue = await page.$eval(`${FROM_PICKER} .date-picker-input`, el => (el as HTMLInputElement).value);
  const displayedMoment = ilMoment(inputValue, 'DD/MM/YYYY');
  const monthsToGoBack =
    (displayedMoment.year() - startDate.year()) * 12 + (displayedMoment.month() - startDate.month());
  for (let i = 0; i < monthsToGoBack; i += 1) {
    const prevMonthSelector = `${FROM_PICKER} .datepicker-month-prev.enabled`;
    await waitUntilElementFound(page, prevMonthSelector, true);
    await clickButton(page, prevMonthSelector);
  }

  // :not(.other-month) avoids adjacent-month cells sharing the same day number.
  const daySelector = `${FROM_PICKER} .datepicker-calendar td.day.selectable:not(.other-month)[data-value="${startDate.date()}"]`;
  await waitUntilElementFound(page, daySelector, true);
  await clickButton(page, daySelector);
}

/**
 * Parses a Yahav amount such as "1,234.56 ₪", "-1,234.56 ₪", "1,234.56- ₪" or "(1,234.56)".
 * Returns undefined for anything that is not a single clear amount (e.g. a date).
 */
export function parseBalanceText(text: string | null | undefined): number | undefined {
  if (!text) return undefined;
  const cleaned = text.replace(/[\u200e\u200f\u202a-\u202e\s]/g, '').replace(/₪|ש"ח|ש״ח/g, '');
  if (!/^[\d.,\-()]+$/.test(cleaned)) return undefined;
  const negative = /^\(.*\)$/.test(cleaned) || cleaned.startsWith('-') || cleaned.endsWith('-');
  const digits = cleaned.replace(/[^\d.,]/g, '');
  if (!/^(\d{1,3}(,\d{3})*|\d+)(\.\d{1,2})?$/.test(digits)) return undefined;
  const value = parseFloat(digits.replace(/,/g, ''));
  return negative && value !== 0 ? -value : value;
}

export const parseBalance = parseBalanceText;

async function getCheckingBalance(page: Page): Promise<number | undefined> {
  const text = await page
    .waitForSelector(CHECKING_BALANCE_SELECTOR, { timeout: 10000 })
    .then(el => el?.evaluate(node => node.textContent?.trim() ?? null) ?? null)
    .catch(() => null);
  return parseBalanceText(text);
}

async function fetchAccountData(
  page: Page,
  startDate: Moment,
  accountID: string,
  balance: number | undefined,
  options?: ScraperOptions,
): Promise<TransactionsAccount> {
  await waitUntilElementDisappear(page, '.loading-bar-spinner');
  await searchByDates(page, startDate);
  await waitUntilElementDisappear(page, '.loading-bar-spinner');
  const txns = await getAccountTransactions(page, options);

  return {
    accountNumber: accountID,
    balance,
    txns,
  };
}

// Multi-portfolio iteration contributed by @mamlukishay (https://github.com/gczobel/israeli-bank-scrapers/pull/1)
// Multi-portfolio accounts render <inline-drop-down> inside form[name="formPortfolioSelect"]
// (Angular ng-if="portfolioList.length > 1") with the current portfolio at .selected-item-top
// and the unselected ones as <li>s; single-portfolio accounts render only the single selector.
// Returned selected-first so fetchAccounts can skip re-selecting on the first iteration.
async function getPortfolioIDs(page: Page): Promise<string[]> {
  await Promise.any([
    page.waitForSelector(ACCOUNT_ID_SELECTOR_MULTI, { timeout: 10000 }),
    page.waitForSelector(ACCOUNT_ID_SELECTOR_SINGLE, { timeout: 10000 }),
  ]).catch(() => null);

  return page.evaluate(
    (multiSelector, optionSelector, singleSelector) => {
      const selected = document.querySelector(multiSelector)?.textContent?.trim();
      if (selected) {
        const others = Array.from(document.querySelectorAll(optionSelector)).map(li => li.textContent?.trim() ?? '');
        return [selected, ...others].filter(Boolean);
      }
      const single = document.querySelector(singleSelector)?.textContent?.trim();
      return single ? [single] : [];
    },
    ACCOUNT_ID_SELECTOR_MULTI,
    PORTFOLIO_OPTION_SELECTOR,
    ACCOUNT_ID_SELECTOR_SINGLE,
  );
}

// Angular's listItemAction navigates the page back to /main/home with the new portfolio
// selected — callers must re-enter the statements flow after this returns.
async function selectPortfolio(page: Page, targetID: string) {
  const clicked = await page.$$eval(
    PORTFOLIO_OPTION_SELECTOR,
    (lis, id) => {
      const target = (lis as HTMLElement[]).find(li => li.textContent?.trim() === id);
      if (!target) return false;
      target.click();
      return true;
    },
    targetID,
  );
  if (!clicked) throw new Error(`Portfolio option not found for ID: ${maskIdentifier(targetID)}`);
  await waitUntilElementDisappear(page, '.loading-bar-spinner');
}

async function fetchAccounts(page: Page, startDate: Moment, options?: ScraperOptions): Promise<TransactionsAccount[]> {
  // Snapshot up front: the dropdown only lists unselected portfolios, so after the first
  // switch we would lose any not yet scraped.
  const portfolioIDs = await getPortfolioIDs(page);
  if (portfolioIDs.length === 0) {
    throw new Error('No portfolios found on /main/home — Yahav DOM likely changed');
  }
  const accounts: TransactionsAccount[] = [];
  for (let i = 0; i < portfolioIDs.length; i += 1) {
    const portfolioID = portfolioIDs[i];
    if (i > 0) {
      await selectPortfolio(page, portfolioID);
    }
    await waitUntilElementFound(page, ACCOUNT_DETAILS_SELECTOR, true);
    // Still on /main/home for this portfolio: read its checking balance before opening the statements.
    const balance = await getCheckingBalance(page);
    await clickButton(page, ACCOUNT_DETAILS_SELECTOR);
    await waitUntilElementFound(page, '.statement-options .selected-item-top', true);
    accounts.push(await fetchAccountData(page, startDate, portfolioID, balance, options));
  }

  return accounts;
}

async function waitReadinessForAll(page: Page) {
  await waitUntilElementFound(page, `${USER_ELEM}`, true);
  await waitUntilElementFound(page, `${PASSWD_ELEM}`, true);
  await waitUntilElementFound(page, `${NATIONALID_ELEM}`, true);
  await waitUntilElementFound(page, `${SUBMIT_LOGIN_SELECTOR}`, true);
}

async function redirectOrDialog(page: Page) {
  // Click on bank messages if any.
  await waitForNavigation(page);
  await waitUntilElementDisappear(page, '.loading-bar-spinner');
  const hasMessage = await elementPresentOnPage(page, '.messaging-links-container');
  if (hasMessage) {
    await clickButton(page, '.link-1');
  }

  const promise1 = page.waitForSelector(ACCOUNT_DETAILS_SELECTOR, { timeout: 30000 });
  const promise2 = page.waitForSelector(OLD_LOGIN_FIELD_SELECTOR, { timeout: 30000 });
  const promises = [promise1, promise2];

  await Promise.race(promises);
  await waitUntilElementDisappear(page, '.loading-bar-spinner');
}

type ScraperSpecificCredentials = { username: string; password: string; nationalID: string };

class YahavScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  getLoginOptions(credentials: ScraperSpecificCredentials) {
    return {
      loginUrl: `${LOGIN_URL}`,
      fields: [
        { selector: `${USER_ELEM}`, value: credentials.username },
        { selector: `${PASSWD_ELEM}`, value: credentials.password },
        { selector: `${NATIONALID_ELEM}`, value: credentials.nationalID },
      ],
      submitButtonSelector: `${SUBMIT_LOGIN_SELECTOR}`,
      checkReadiness: async () => waitReadinessForAll(this.page),
      postAction: async () => redirectOrDialog(this.page),
      possibleResults: getPossibleLoginResults(this.page),
    };
  }

  async fetchData() {
    await waitUntilElementFound(this.page, ACCOUNT_DETAILS_SELECTOR, true);

    const defaultStartMoment = ilMoment().subtract(3, 'months').add(1, 'day');
    const startDate = this.options.startDate || defaultStartMoment.toDate();
    const startMoment = ilMoment.min(ilMoment.max(defaultStartMoment, ilMoment(startDate)), ilMoment());

    const accounts = await fetchAccounts(this.page, startMoment, this.options);

    return {
      success: true,
      accounts,
    };
  }
}

export default YahavScraper;
