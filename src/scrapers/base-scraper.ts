import { EventEmitter } from 'events';
import { type CompanyTypes, ScraperProgressTypes } from '../definitions';
import { getDebug } from '../helpers/debug';
import { TimeoutError } from '../helpers/waiting';
import { createGenericError, createTimeoutError } from './errors';
import {
  type Scraper,
  type ScraperCredentials,
  type ScraperGetLongTermTwoFactorTokenResult,
  type ScraperLoginResult,
  type ScraperOptions,
  type ScraperScrapingResult,
  type ScraperTwoFactorAuthTriggerResult,
} from './interface';

const SCRAPE_PROGRESS = 'SCRAPE_PROGRESS';
const debug = getDebug('base-scraper');

function isTimeoutError(error: unknown): boolean {
  return error instanceof TimeoutError || (error instanceof Error && error.name === 'TimeoutError');
}

function createErrorResult(error: unknown): ScraperScrapingResult {
  const message = error instanceof Error ? error.message : String(error);
  if (isTimeoutError(error)) {
    return createTimeoutError(message);
  }
  return createGenericError(message);
}

export class BaseScraper<TCredentials extends ScraperCredentials> implements Scraper<TCredentials> {
  private eventEmitter = new EventEmitter();

  constructor(public options: ScraperOptions) {}

  // eslint-disable-next-line  @typescript-eslint/require-await
  async initialize() {
    this.emitProgress(ScraperProgressTypes.Initializing);
  }

  async scrape(credentials: TCredentials): Promise<ScraperScrapingResult> {
    this.emitProgress(ScraperProgressTypes.StartScraping);

    let scrapeResult: ScraperScrapingResult = createGenericError('Scrape did not complete');
    let initialized = false;

    try {
      await this.initialize();
      initialized = true;
    } catch (e) {
      scrapeResult = createErrorResult(e);
    }

    if (initialized) {
      let loginResult: ScraperLoginResult | undefined;
      try {
        loginResult = await this.login(credentials);
      } catch (e) {
        loginResult = createErrorResult(e);
      }

      if (!loginResult) {
        scrapeResult = createGenericError('login() returned no result');
      } else if (loginResult.success) {
        try {
          const fetchResult = await this.fetchData();
          scrapeResult = fetchResult || createGenericError('fetchData() returned no result');
        } catch (e) {
          scrapeResult = createErrorResult(e);
        }
      } else {
        scrapeResult = loginResult;
      }
    }

    try {
      await this.terminate(scrapeResult.success === true);
    } catch (e) {
      // A cleanup failure must never replace an already collected result.
      debug(`terminate() failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.emitProgress(ScraperProgressTypes.EndScraping);
    }

    return scrapeResult;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  triggerTwoFactorAuth(_phoneNumber: string): Promise<ScraperTwoFactorAuthTriggerResult> {
    throw new Error(`triggerTwoFactorAuth() is not created in ${this.options.companyId}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getLongTermTwoFactorToken(_otpCode: string): Promise<ScraperGetLongTermTwoFactorTokenResult> {
    throw new Error(`getLongTermTwoFactorToken() is not created in ${this.options.companyId}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/require-await
  protected async login(_credentials: TCredentials): Promise<ScraperLoginResult> {
    throw new Error(`login() is not created in ${this.options.companyId}`);
  }

  // eslint-disable-next-line  @typescript-eslint/require-await
  protected async fetchData(): Promise<ScraperScrapingResult> {
    throw new Error(`fetchData() is not created in ${this.options.companyId}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/require-await
  protected async terminate(_success: boolean) {
    this.emitProgress(ScraperProgressTypes.Terminating);
  }

  protected emitProgress(type: ScraperProgressTypes) {
    this.emit(SCRAPE_PROGRESS, { type });
  }

  protected emit(eventName: string, payload: Record<string, any>) {
    this.eventEmitter.emit(eventName, this.options.companyId, payload);
  }

  onProgress(func: (companyId: CompanyTypes, payload: { type: ScraperProgressTypes }) => void): () => void {
    this.eventEmitter.on(SCRAPE_PROGRESS, func);
    return () => {
      this.eventEmitter.off(SCRAPE_PROGRESS, func);
    };
  }
}
