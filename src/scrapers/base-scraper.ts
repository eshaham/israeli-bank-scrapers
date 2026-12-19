import { EventEmitter } from 'events';
import moment from 'moment-timezone';
import { type CompanyTypes, ScraperProgressTypes } from '../definitions';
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

function isTimeoutError(error: unknown): boolean {
  return error instanceof TimeoutError || (error instanceof Error && error.name === 'TimeoutError');
}

function createErrorResult(error: unknown): ScraperScrapingResult {
  const message = error instanceof Error ? error.message : String(error);
  return isTimeoutError(error) ? createTimeoutError(message) : createGenericError(message);
}

export class BaseScraper<TCredentials extends ScraperCredentials> implements Scraper<TCredentials> {
  private eventEmitter = new EventEmitter();

  constructor(public options: ScraperOptions) {}

  // eslint-disable-next-line  @typescript-eslint/require-await
  async initialize() {
    this.emitProgress(ScraperProgressTypes.Initializing);
    moment.tz.setDefault('Asia/Jerusalem');
  }

  async scrape(credentials: TCredentials): Promise<ScraperScrapingResult> {
    this.emitProgress(ScraperProgressTypes.StartScraping);

    let scrapeResult: ScraperScrapingResult;
    try {
      await this.initialize();

      let loginResult;
      try {
        loginResult = await this.login(credentials);
      } catch (e) {
        loginResult = createErrorResult(e);
      }

      if (loginResult.success) {
        try {
          scrapeResult = await this.fetchData();
        } catch (e) {
          scrapeResult = createErrorResult(e);
        }
      } else {
        scrapeResult = loginResult;
      }
    } catch (e) {
      scrapeResult = createErrorResult(e);
    }

    try {
      const success = scrapeResult.success === true;
      await this.terminate(success);
    } catch {
      // Cleanup failures must not replace the scrape result.
    }
    this.emitProgress(ScraperProgressTypes.EndScraping);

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

  onProgress(func: (companyId: CompanyTypes, payload: { type: ScraperProgressTypes }) => void) {
    this.eventEmitter.on(SCRAPE_PROGRESS, func);
  }
}
