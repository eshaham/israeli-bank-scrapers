import { type BrowserContext, type Browser, type Page } from 'puppeteer';
import { type CompanyTypes, type ScraperProgressTypes } from '../definitions';
import { type TransactionsAccount } from '../transactions';
import { type ErrorResult, type ScraperErrorTypes } from './errors';

export type CompanyCredentials = {
  [CompanyTypes.hapoalim]: { userCode: string; password: string };
  [CompanyTypes.leumi]: { username: string; password: string };
  [CompanyTypes.beyahadBishvilha]: { id: string; password: string };
  [CompanyTypes.mizrahi]: { username: string; password: string };
  [CompanyTypes.discount]: { id: string; password: string; num: string };
  [CompanyTypes.mercantile]: { id: string; password: string; num: string };
  [CompanyTypes.otsarHahayal]: { username: string; password: string };
  [CompanyTypes.visaCal]:
    | { username: string; password: string }
    | { id: string; last4Digits: string; otpCodeRetriever: () => Promise<string> };
  [CompanyTypes.max]: { username: string; password: string };
  [CompanyTypes.isracard]: { id: string; password: string; card6Digits: string };
  [CompanyTypes.amex]: { id: string; password: string; card6Digits: string };
  [CompanyTypes.union]: { username: string; password: string };
  [CompanyTypes.beinleumi]: { username: string; password: string };
  [CompanyTypes.massad]: { username: string; password: string };
  [CompanyTypes.yahav]: { username: string; password: string; nationalID: string };
  [CompanyTypes.oneZero]: { email: string; password: string } & (
    | {
        otpCodeRetriever: () => Promise<string>;
        phoneNumber: string;
      }
    | {
        otpLongTermToken: string;
      }
  );
  [CompanyTypes.behatsdaa]: { id: string; password: string };
  [CompanyTypes.pagi]: { username: string; password: string };
};

export type ScraperCredentials = CompanyCredentials[keyof CompanyCredentials];

export type OptInFeatures =
  | 'isracard-amex:skipAdditionalTransactionInformation'
  | 'isracard-amex:bitTransferRecipientMemo'
  | 'mizrahi:pendingIfNoIdentifier'
  | 'mizrahi:pendingIfHasGenericDescription'
  | 'mizrahi:pendingIfTodayTransaction'
  | 'mizrahi:compositeTransactionIdentifier'
  | 'beinleumi-group:compositeTransactionIdentifier'
  | 'max:websiteLoginFallback'
  | 'max:stableTransactionIdentifier';

export interface FutureDebit {
  amount: number;
  amountCurrency: string;
  chargeDate?: string;
  bankAccountNumber?: string;
}

interface ExternalBrowserOptions {
  /**
   * An externally created browser instance.
   * you can get a browser directly from puppeteer via `puppeteer.launch()`
   *
   * Note: The browser will be closed by the library after the scraper finishes unless `skipCloseBrowser` is set to true
   */
  browser: Browser;

  /**
   * If true, the browser will not be closed by the library after the scraper finishes
   */
  skipCloseBrowser?: boolean;
}

interface ExternalBrowserContextOptions {
  /**
   * An externally managed browser context. This is useful when you want to manage the browser
   */
  browserContext: BrowserContext;
}

interface DefaultBrowserOptions {
  /**
   * shows the browser while scraping, good for debugging (default false)
   */
  showBrowser?: boolean;

  /**
   * provide a patch to local chromium to be used by puppeteer. Relevant when using
   * `israeli-bank-scrapers-core` library
   */
  executablePath?: string;

  /**
   * additional arguments to pass to the browser instance. The list of flags can be found in
   *
   * https://developer.mozilla.org/en-US/docs/Mozilla/Command_Line_Options
   * https://peter.sh/experiments/chromium-command-line-switches/
   */
  args?: string[];

  /**
   * Maximum navigation time in milliseconds, pass 0 to disable timeout.
   * @default 30000
   */
  timeout?: number;

  /**
   * adjust the browser instance before it is being used
   *
   * @param browser
   */
  prepareBrowser?: (browser: Browser) => Promise<void>;
}

type ScraperBrowserOptions = ExternalBrowserOptions | ExternalBrowserContextOptions | DefaultBrowserOptions;

export type ScraperOptions<TCompany extends CompanyTypes = CompanyTypes> = ScraperBrowserOptions & {
  /**
   * The company you want to scrape
   */
  companyId: TCompany;

  /**
   * include more debug info about in the output
   */
  verbose?: boolean;

  /**
   * the date to fetch transactions from (can't be before the minimum allowed time difference for the scraper)
   */
  startDate: Date;

  /**
   * scrape transactions to be processed X months in the future
   */
  futureMonthsToScrape?: number;

  /**
   * if set to true, all installment transactions will be combine into the first one
   */
  combineInstallments?: boolean;

  /**
   * adjust the page instance before it is being used.
   *
   * @param page
   */
  preparePage?: (page: Page) => Promise<void>;

  /**
   * if set, store a screenshot if failed to scrape. Used for debug purposes
   */
  storeFailureScreenShotPath?: string;

  /**
   * if set, will set the timeout in milliseconds of puppeteer's `page.setDefaultTimeout`.
   */
  defaultTimeout?: number;

  /**
   * Options for manipulation of output data
   */
  outputData?: OutputDataOptions;

  /**
   * Perform additional operation for each transaction to get more information (Like category) about it.
   * Please note: It will take more time to finish the process.
   */
  additionalTransactionInformation?: boolean;

  /**
   * Include the raw transaction object as received from the scraper source for debugging purposes.
   * @default false
   */
  includeRawTransaction?: boolean;

  /**
   * Adjust the viewport size of the browser page.
   * If not set, the default viewport size of 1024x768 will be used.
   */
  viewportSize?: {
    width: number;
    height: number;
  };

  /**
   * The number of times to retry the navigation in case of a failure (default 0)
   */
  navigationRetryCount?: number;

  /**
   * Opt-in features for the scrapers, allowing safe rollout of new breaking changes.
   */
  optInFeatures?: Array<OptInFeatures>;
};

export interface OutputDataOptions {
  /**
   * if true, the result wouldn't be filtered out by date, and you will return unfiltered scrapped data.
   */
  enableTransactionsFilterByDate?: boolean;
}

export interface ScraperScrapingResult {
  success: boolean;
  accounts?: TransactionsAccount[];
  futureDebits?: FutureDebit[];
  errorType?: ScraperErrorTypes;
  errorMessage?: string; // only on success=false
}

export interface Scraper<TCredentials extends ScraperCredentials> {
  scrape(credentials: TCredentials): Promise<ScraperScrapingResult>;
  onProgress(func: (companyId: CompanyTypes, payload: { type: ScraperProgressTypes }) => void): () => void;
  triggerTwoFactorAuth(phoneNumber: string): Promise<ScraperTwoFactorAuthTriggerResult>;
  getLongTermTwoFactorToken(otpCode: string): Promise<ScraperGetLongTermTwoFactorTokenResult>;
}

export type ScraperTwoFactorAuthTriggerResult =
  | ErrorResult
  | {
      success: true;
    };

export type ScraperGetLongTermTwoFactorTokenResult =
  | ErrorResult
  | {
      success: true;
      longTermTwoFactorAuthToken: string;
    };

export interface ScraperLoginResult {
  success: boolean;
  errorType?: ScraperErrorTypes;
  errorMessage?: string; // only on success=false
  persistentOtpToken?: string;
}
