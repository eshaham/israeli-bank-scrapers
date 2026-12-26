import { ilMoment, safeMoment, type Moment } from '../helpers/dates';
import { type Page } from 'puppeteer';
import { DOLLAR_CURRENCY, EURO_CURRENCY, SHEKEL_CURRENCY } from '../constants';
import getAllMonthMoments from '../helpers/dates';
import { getDebug } from '../helpers/debug';
import { clickButton, elementPresentOnPage, waitUntilElementFound } from '../helpers/elements-interactions';
import { fetchGetWithinPage } from '../helpers/fetch';
import {
  filterOldTransactions,
  fixInstallments,
  sortTransactionsByDate,
  getRawTransaction,
} from '../helpers/transactions';
import { TransactionStatuses, TransactionTypes, type Transaction, type TransactionsAccount } from '../transactions';
import { BaseScraperWithBrowser, LoginResults, type LoginOptions } from './base-scraper-with-browser';
import { type ScraperOptions } from './interface';

const debug = getDebug('max');

export interface ScrapedTransaction {
  shortCardNumber: string;
  paymentDate?: string;
  purchaseDate: string;
  actualPaymentAmount: string;
  paymentCurrency: number | null;
  originalCurrency: string;
  originalAmount: number;
  planName: string;
  planTypeId: number;
  comments: string;
  merchantName: string;
  categoryId: number;
  fundsTransferComment?: string;
  fundsTransferReceiverOrTransfer?: string;
  promotionClub?: string | null;
  promotionAmount?: number | null;
  uid?: string | number | null;
  dealData?: {
    arn?: string;
    authorizationNumber?: string | number | null;
  };
}

const BASE_API_ACTIONS_URL = 'https://onlinelcapi.max.co.il';
const WEBSITE = 'https://www.max.co.il';
const LOGIN_URL = `${BASE_API_ACTIONS_URL}/api/registered/clientcontext`;

// Subset of Max's LoginStatus enum, with locally normalized names.
// Source: https://www.max.co.il/main-es2015.fb3c4dbdfbfa73f8df44.js.map
// Original source: ClientApp/app/shared/cardholders-core/models/login-result.ts:19-27.
enum MaxLoginStatus {
  Success = 0,
  PasswordExpired = 1,
  Failed = 4,
}

// Inferred name for the LoginCode used here, not an enum published by Max (LoginCode is a number).
// Source: https://www.max.co.il/main-es2015.fb3c4dbdfbfa73f8df44.js.map
// Original source: ClientApp/app/modules/login/login-popup/base-components/base-login.component.ts:263-275.
// Case 11 displays wrongDetails11 or wrongDetails11Id.
enum MaxLoginCode {
  InvalidDetails = 11,
}

// Inferred name for the ReturnCode used here, not an enum published by Max (ReturnCode is a number).
// Source: https://www.max.co.il/main-es2015.fb3c4dbdfbfa73f8df44.js.map
// Original source: ClientApp/app/modules/login/login-popup/otp-login-form/otp-login-form.component.ts:294-326.
// Case 0 advances the OTP flow; API request success alone does not mean login succeeded.
enum MaxReturnCode {
  Success = 0,
}

enum MaxPlanName {
  Normal = 'רגילה',
  ImmediateCharge = 'חיוב עסקות מיידי',
  InternetShopping = 'אינטרנט/חו"ל',
  Installments = 'תשלומים',
  MonthlyCharge = 'חיוב חודשי',
  OneMonthPostponed = 'דחוי חודש',
  MonthlyPostponed = 'דחוי לחיוב החודשי',
  MonthlyPayment = 'תשלום חודשי',
  FuturePurchaseFinancing = 'מימון לרכישה עתידית',
  MonthlyPostponedInstallments = 'דחוי חודש תשלומים',
  ThirtyDaysPlus = 'עסקת 30 פלוס',
  TwoMonthsPostponed = 'דחוי חודשיים',
  TwoMonthsPostponed2 = "דחוי 2 ח' תשלומים",
  MonthlyChargePlusInterest = 'חודשי + ריבית',
  Credit = 'קרדיט',
  CreditOutsideTheLimit = 'קרדיט-מחוץ למסגרת',
  AccumulatingBasket = 'סל מצטבר',
  PostponedTransactionInstallments = 'פריסת העסקה הדחויה',
  ReplacementCard = 'כרטיס חליפי',
  EarlyRepayment = 'פרעון מוקדם',
  MonthlyCardFee = 'דמי כרטיס',
  CurrencyPocket = 'חיוב ארנק מטח',
  MonthlyChargeDistribution = 'חלוקת חיוב חודשי',
  TransferToAccumulatingBasket = 'העברה לסל מצטבר',
}

interface HomePageCard {
  Last4Digits: string;
  CreditLimit: number | null;
  OpenToBuy: number | null;
  CycleSummary: Array<{
    Date: string;
    CurrencySymbol: string;
  }>;
}

interface HomePageDataResult {
  Result?: {
    UserCards?: {
      Cards?: HomePageCard[];
    };
  };
}

const categories = new Map<number, string>();

export function getTransactionsUrl(monthMoment: Moment) {
  const month = monthMoment.month() + 1;
  const year = monthMoment.year();
  const date = `${year}-${String(month).padStart(2, '0')}-01`;

  /**
   * url explanation:
   * userIndex: -1 for all account owners
   * cardIndex: -1 for all cards under the account
   * all other query params are static, beside the date which changes for request per month
   */
  const url = new URL(`${BASE_API_ACTIONS_URL}/api/registered/transactionDetails/getTransactionsAndGraphs`);
  url.searchParams.set(
    'filterData',
    `{"userIndex":-1,"cardIndex":-1,"monthView":true,"date":"${date}","dates":{"startDate":"0","endDate":"0"},"bankAccount":{"bankAccountIndex":-1,"cards":null}}`,
  );
  url.searchParams.set('firstCallCardIndex', '-1');
  return url.toString();
}

interface FetchCategoryResult {
  result?: Array<{
    id: number;
    name: string;
  }>;
}

export async function loadHomePageData(page: Page): Promise<Map<string, HomePageCard>> {
  debug('Loading home page data for card balances');
  const cardMap = new Map<string, HomePageCard>();
  try {
    const pageUrl = typeof page.url === 'function' ? page.url() : '';
    const origin = pageUrl && new URL(pageUrl).origin === WEBSITE ? WEBSITE : BASE_API_ACTIONS_URL;
    const res = await fetchGetWithinPage<HomePageDataResult>(page, `${origin}/api/registered/getHomePageData`);
    if (res?.Result?.UserCards?.Cards) {
      for (const card of res.Result.UserCards.Cards) {
        if (card) {
          cardMap.set(card.Last4Digits, card);
        }
      }
    }
  } catch (error) {
    debug('Failed to load home page data, continuing without card balances: %s', error);
  }
  return cardMap;
}

function getCardBalance(card: HomePageCard): number | undefined {
  if (card.CreditLimit == null || card.OpenToBuy == null) return undefined;
  const balance = -(card.CreditLimit - card.OpenToBuy);
  return Math.round(balance * 100) / 100;
}

export function getCardBalanceDate(card: HomePageCard): string | undefined {
  const shekelEntry = card?.CycleSummary?.find(entry => entry?.CurrencySymbol?.includes('₪'));
  return shekelEntry ? shekelEntry.Date : undefined;
}

export async function loadCategories(page: Page) {
  debug('Loading categories');
  try {
    const res = await fetchGetWithinPage<FetchCategoryResult>(
      page,
      `${BASE_API_ACTIONS_URL}/api/contents/getCategories`,
    );
    if (res && Array.isArray(res.result)) {
      debug(`${res.result.length} categories loaded`);
      res.result?.forEach(({ id, name }) => categories.set(id, name));
    }
  } catch (error) {
    debug('Failed to load categories, continuing without category names: %s', error);
  }
}

export function getTransactionType(planName: string, planTypeId: number) {
  const cleanedUpTxnTypeStr = (planName ?? '').replace(/\s+/g, ' ').trim() as MaxPlanName;
  switch (cleanedUpTxnTypeStr) {
    case MaxPlanName.ImmediateCharge:
    case MaxPlanName.Normal:
    case MaxPlanName.MonthlyCharge:
    case MaxPlanName.OneMonthPostponed:
    case MaxPlanName.MonthlyPostponed:
    case MaxPlanName.FuturePurchaseFinancing:
    case MaxPlanName.MonthlyPayment:
    case MaxPlanName.MonthlyPostponedInstallments:
    case MaxPlanName.ThirtyDaysPlus:
    case MaxPlanName.TwoMonthsPostponed:
    case MaxPlanName.TwoMonthsPostponed2:
    case MaxPlanName.AccumulatingBasket:
    case MaxPlanName.InternetShopping:
    case MaxPlanName.MonthlyChargePlusInterest:
    case MaxPlanName.PostponedTransactionInstallments:
    case MaxPlanName.ReplacementCard:
    case MaxPlanName.EarlyRepayment:
    case MaxPlanName.MonthlyCardFee:
    case MaxPlanName.CurrencyPocket:
    case MaxPlanName.MonthlyChargeDistribution:
    case MaxPlanName.TransferToAccumulatingBasket:
      return TransactionTypes.Normal;
    case MaxPlanName.Installments:
    case MaxPlanName.Credit:
    case MaxPlanName.CreditOutsideTheLimit:
      return TransactionTypes.Installments;
    default:
      switch (planTypeId) {
        case 2:
        case 3:
          return TransactionTypes.Installments;
        case 5:
          return TransactionTypes.Normal;
        default:
          // An unknown plan name must not abort the whole scrape, so treat it as a normal transaction
          debug(`Unknown transaction type ${cleanedUpTxnTypeStr as string} (planTypeId ${planTypeId})`);
          return TransactionTypes.Normal;
      }
  }
}

function getInstallmentsInfo(comments: string) {
  if (!comments) {
    return undefined;
  }
  const matches = comments.match(/\d+/g);
  if (!matches || matches.length < 2) {
    return undefined;
  }

  return {
    number: parseInt(matches[0], 10),
    total: parseInt(matches[1], 10),
  };
}

function getChargedCurrency(currencyId: number | null) {
  switch (currencyId) {
    case 376:
      return SHEKEL_CURRENCY;
    case 840:
      return DOLLAR_CURRENCY;
    case 978:
      return EURO_CURRENCY;
    default:
      return undefined;
  }
}

export function getMemo({
  comments,
  fundsTransferReceiverOrTransfer,
  fundsTransferComment,
  promotionClub,
  promotionAmount,
}: Pick<
  ScrapedTransaction,
  'comments' | 'fundsTransferReceiverOrTransfer' | 'fundsTransferComment' | 'promotionClub' | 'promotionAmount'
>) {
  let memo = comments;
  if (fundsTransferReceiverOrTransfer) {
    memo = comments ? `${comments} ${fundsTransferReceiverOrTransfer}` : fundsTransferReceiverOrTransfer;
    memo = fundsTransferComment ? `${memo}: ${fundsTransferComment}` : memo;
  }

  const promotion = [promotionClub, promotionAmount].filter(value => value != null && value !== '').join(': ');
  return promotion ? [memo, promotion].filter(Boolean).join(' | ') : memo;
}

function getStableIdentifierValue(value: unknown): string | number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value !== 0 ? value : undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  const normalized = trimmed.replace(/[\s.-]/g, '');
  if (!normalized || /^0+$/.test(normalized)) {
    return undefined;
  }
  return trimmed;
}

export function mapTransaction(rawTransaction: ScrapedTransaction, options?: ScraperOptions): Transaction {
  const isPending = !rawTransaction.paymentDate;
  const paymentDateMoment = safeMoment(rawTransaction.paymentDate);
  const purchaseDateMoment = safeMoment(rawTransaction.purchaseDate);
  const processedDate = paymentDateMoment?.toISOString() ?? purchaseDateMoment?.toISOString() ?? '';
  const status = isPending ? TransactionStatuses.Pending : TransactionStatuses.Completed;

  const installments = getInstallmentsInfo(rawTransaction.comments);
  const useStableIdentifier = options?.optInFeatures?.includes('max:stableTransactionIdentifier');
  const legacyIdentifier = rawTransaction.dealData?.arn;
  const identifierBase = useStableIdentifier
    ? (getStableIdentifierValue(rawTransaction.uid) ??
      getStableIdentifierValue(rawTransaction.dealData?.authorizationNumber) ??
      getStableIdentifierValue(legacyIdentifier))
    : legacyIdentifier;
  let identifier: string | number | undefined;
  if (installments) {
    identifier =
      useStableIdentifier && identifierBase === undefined ? undefined : `${identifierBase}_${installments.number}`;
  } else {
    identifier = identifierBase;
  }

  const result: Transaction = {
    type: getTransactionType(rawTransaction.planName, rawTransaction.planTypeId),
    date: purchaseDateMoment?.toISOString() ?? processedDate,
    processedDate,
    originalAmount: -rawTransaction.originalAmount,
    originalCurrency: rawTransaction.originalCurrency,
    chargedAmount: -rawTransaction.actualPaymentAmount,
    chargedCurrency: getChargedCurrency(rawTransaction.paymentCurrency),
    description: (rawTransaction.merchantName ?? '').trim(),
    memo: getMemo(rawTransaction),
    category: categories.get(rawTransaction?.categoryId),
    installments,
    identifier,
    status,
  };

  if (options?.includeRawTransaction) {
    result.rawTransaction = getRawTransaction(rawTransaction);
  }

  return result;
}
interface ScrapedTransactionsResult {
  result?: {
    transactions: ScrapedTransaction[];
  };
}

export async function fetchTransactionsForMonth(page: Page, monthMoment: Moment, options?: ScraperOptions) {
  const url = getTransactionsUrl(monthMoment);

  const data = await fetchGetWithinPage<ScrapedTransactionsResult>(page, url);
  const transactionsByAccount: Record<string, Transaction[]> = {};

  if (!data || !data.result) return transactionsByAccount;

  (data.result.transactions ?? [])
    // Filter out non-transactions without a plan type, e.g. summary rows, and rows with no usable date.
    .filter(transaction => {
      if (!transaction?.planName || !transaction.shortCardNumber) {
        return false;
      }
      return Boolean(safeMoment(transaction.purchaseDate) || safeMoment(transaction.paymentDate));
    })
    .forEach((transaction: ScrapedTransaction) => {
      if (!transactionsByAccount[transaction.shortCardNumber]) {
        transactionsByAccount[transaction.shortCardNumber] = [];
      }

      const mappedTransaction = mapTransaction(transaction, options);
      transactionsByAccount[transaction.shortCardNumber].push(mappedTransaction);
    });

  return transactionsByAccount;
}

function addResult(allResults: Record<string, Transaction[]>, result: Record<string, Transaction[]>) {
  const clonedResults: Record<string, Transaction[]> = { ...allResults };
  Object.keys(result).forEach(accountNumber => {
    if (!clonedResults[accountNumber]) {
      clonedResults[accountNumber] = [];
    }
    clonedResults[accountNumber].push(...result[accountNumber]);
  });
  return clonedResults;
}

function prepareTransactions(
  txns: Transaction[],
  startMoment: Moment,
  combineInstallments: boolean,
  enableTransactionsFilterByDate: boolean,
) {
  let clonedTxns = Array.from(txns);
  if (!combineInstallments) {
    clonedTxns = fixInstallments(clonedTxns);
  }
  clonedTxns = sortTransactionsByDate(clonedTxns);
  clonedTxns = enableTransactionsFilterByDate
    ? filterOldTransactions(clonedTxns, startMoment, combineInstallments || false)
    : clonedTxns;
  return clonedTxns;
}

export async function scrapeMonths<T>(
  months: Moment[],
  fetchMonth: (month: Moment) => Promise<T>,
): Promise<{ results: T[]; errors: unknown[] }> {
  const results: T[] = [];
  const errors: unknown[] = [];

  for (const month of months) {
    try {
      results.push(await fetchMonth(month));
    } catch (error) {
      debug('failed to fetch month %s, continuing: %s', month.format('YYYY-MM'), error);
      errors.push(error);
    }
  }

  return { results, errors };
}

export async function fetchTransactions(page: Page, options: ScraperOptions) {
  const futureMonthsToScrape = options.futureMonthsToScrape ?? 1;
  const defaultStartMoment = ilMoment().subtract(1, 'years');
  const startMomentLimit = ilMoment().subtract(4, 'years');
  const startDate = options.startDate || defaultStartMoment.toDate();
  const startMoment = ilMoment.max(startMomentLimit, ilMoment(startDate));
  const allMonths = getAllMonthMoments(startMoment, futureMonthsToScrape);

  await loadCategories(page);
  const homePageCards = await loadHomePageData(page);

  const { results, errors } = await scrapeMonths(allMonths, month => fetchTransactionsForMonth(page, month, options));
  if (results.length === 0 && errors.length > 0) {
    throw errors[0];
  }

  let allResults: Record<string, Transaction[]> = {};
  for (const result of results) {
    allResults = addResult(allResults, result);
  }

  Object.keys(allResults).forEach(accountNumber => {
    let txns = allResults[accountNumber];
    txns = prepareTransactions(
      txns,
      startMoment,
      options.combineInstallments || false,
      options.outputData?.enableTransactionsFilterByDate ?? true,
    );
    allResults[accountNumber] = txns;
  });

  return { allResults, homePageCards };
}

type ScraperSpecificCredentials = { username: string; password: string };

const INVALID_DETAILS = '#popupWrongDetails';
const LOGIN_ERROR = '#popupCardHoldersLoginError';

class MaxLoginBadRequest extends Error {}

function websiteLogin(page: Page, credentials: ScraperSpecificCredentials): LoginOptions {
  const loginLink = '.personal-area > a.go-to-personal-area';
  const success = `${WEBSITE}/homepage/personal`;
  const expired = `${WEBSITE}/renew-password`;
  return {
    loginUrl: `${WEBSITE}/login`,
    waitUntil: 'domcontentloaded',
    checkReadiness: () => waitUntilElementFound(page, loginLink, true),
    preAction: async () => {
      if (await elementPresentOnPage(page, '#closePopup')) await clickButton(page, '#closePopup');
      await clickButton(page, loginLink);
      if (await elementPresentOnPage(page, '.login-link#private')) await clickButton(page, '.login-link#private');
      await waitUntilElementFound(page, '#login-password-link', true);
      await clickButton(page, '#login-password-link');
      await waitUntilElementFound(page, '#login-password.tab-pane.active app-user-login-form', true);
      if (new URL(page.url()).origin !== WEBSITE) throw new Error('Unexpected Max login origin');
    },
    fields: [
      { selector: '#user-name', value: credentials.username },
      { selector: '#password', value: credentials.password },
    ],
    submitButtonSelector: 'app-user-login-form .general-button.send-me-code',
    postAction: async () => {
      // Background tabs may suspend animation frames while waiting for the redirect.
      await page.waitForFunction(
        (urls, dialogs) =>
          urls.includes(location.href) ||
          dialogs.some(selector => document.querySelector(selector)?.getClientRects().length),
        { polling: 200 },
        [success, expired],
        [INVALID_DETAILS, LOGIN_ERROR],
      );
    },
    possibleResults: {
      [LoginResults.Success]: [success],
      [LoginResults.ChangePassword]: [expired],
      [LoginResults.InvalidPassword]: [
        () => page.evaluate(selector => !!document.querySelector(selector)?.getClientRects().length, INVALID_DETAILS),
      ],
    },
  };
}

class MaxScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  private useWebsite = false;

  async login(credentials: ScraperSpecificCredentials) {
    this.useWebsite = false;
    try {
      return await super.login(credentials);
    } catch (error) {
      if (!(error instanceof MaxLoginBadRequest) || !this.options.optInFeatures?.includes('max:websiteLoginFallback')) {
        throw error;
      }
      this.useWebsite = true;
      return super.login(credentials);
    }
  }

  getLoginOptions(credentials: ScraperSpecificCredentials): LoginOptions {
    if (this.useWebsite) return websiteLogin(this.page, credentials);
    let version = '';
    let loginResult: { code: number; status?: number; loginCode?: number } | undefined;
    return {
      loginUrl: LOGIN_URL,
      fields: [],
      checkReadiness: async () => {
        const context = await this.page.evaluate(() => {
          try {
            const body = JSON.parse(document.querySelector('pre')?.textContent || document.body.innerText);
            return {
              code: body.ReturnCode,
              authenticated: body.Result?.IsAuthenticated,
              version: body.Result?.Version,
            };
          } catch {
            return null;
          }
        });
        if (context?.code !== MaxReturnCode.Success || typeof context.authenticated !== 'boolean') {
          throw new Error('Max API login bootstrap is unavailable or blocked');
        }
        version = context.version || '';
      },
      submitButtonSelector: async () => {
        const result = await this.page.evaluate(
          async ({ baseUrl, credentials, version }) => {
            const badRequest = Symbol();
            let token: string | null = null;
            let sessionId = crypto.randomUUID();
            const correlationId = crypto.randomUUID();
            async function post(path: string, body: Record<string, unknown>) {
              const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                SID: sessionId,
                CID: correlationId,
                URF: '',
                CAV: version,
              };
              const xsrf = document.cookie.split('; ').find(cookie => cookie.startsWith('OnlineLC-XSRF-TOKEN='));
              if (xsrf) headers['X-OnlineLC-XSRF-TOKEN'] = xsrf.slice('OnlineLC-XSRF-TOKEN='.length);
              if (token) headers.Authorization = `Bearer ${token}`;
              const response = await fetch(`${baseUrl}/api/login/${path}`, {
                method: 'POST',
                credentials: 'include',
                redirect: 'error',
                headers,
                body: JSON.stringify(body),
              });
              if (path === 'login' && response.status === 400) return badRequest;
              if (!response.ok) throw new Error(`Max API login request failed (${response.status})`);
              token = response.headers.get('Token');
              if (response.status === 204) return null;
              if (!response.headers.get('Content-Type')?.includes('application/json')) {
                throw new Error('Max API login returned a non-JSON response or challenge');
              }
              return response.json();
            }
            await post('logoff', { logoff: true });
            sessionId = crypto.randomUUID();
            const response = await post('login', {
              username: credentials.username,
              password: credentials.password,
              id: null,
            });
            if (response === badRequest) return null;
            return {
              code: response.ReturnCode,
              status: response.Result?.LoginStatus,
              loginCode: response.Result?.LoginCode,
            };
          },
          { baseUrl: BASE_API_ACTIONS_URL, credentials, version },
        );
        if (result === null) throw new MaxLoginBadRequest('Max API login request failed (400)');
        loginResult = result as { code: number; status?: number; loginCode?: number };
      },
      postAction: async () => {},
      possibleResults: {
        [LoginResults.Success]: [
          () =>
            Promise.resolve(
              loginResult?.code === MaxReturnCode.Success && loginResult.status === MaxLoginStatus.Success,
            ),
        ],
        [LoginResults.ChangePassword]: [() => Promise.resolve(loginResult?.status === MaxLoginStatus.PasswordExpired)],
        [LoginResults.InvalidPassword]: [
          () =>
            Promise.resolve(
              loginResult?.code === MaxReturnCode.Success &&
                loginResult.status === MaxLoginStatus.Failed &&
                loginResult.loginCode === MaxLoginCode.InvalidDetails,
            ),
        ],
      },
      waitUntil: 'domcontentloaded',
    };
  }

  async fetchData() {
    const { allResults, homePageCards } = await fetchTransactions(this.page, this.options);
    const accounts: TransactionsAccount[] = Object.keys(allResults).map(accountNumber => {
      const card = homePageCards.get(accountNumber);
      return {
        accountNumber,
        txns: allResults[accountNumber],
        balance: card ? getCardBalance(card) : undefined,
        balanceDate: card ? getCardBalanceDate(card) : undefined,
        cardFrame: card?.CreditLimit ?? undefined,
      };
    });

    return {
      success: true,
      accounts,
    };
  }
}

export default MaxScraper;
