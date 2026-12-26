import { ilMoment } from '../helpers/dates';
import { getDebug, maskIdentifier } from '../helpers/debug';
import { fetchGraphql, fetchPost } from '../helpers/fetch';
import { scrapeAccounts } from '../helpers/scrape-accounts';
import { getRawTransaction } from '../helpers/transactions';
import {
  type Transaction as ScrapingTransaction,
  TransactionStatuses,
  TransactionTypes,
  type TransactionsAccount,
} from '../transactions';
import { BaseScraper } from './base-scraper';
import { ScraperErrorTypes, createGenericError } from './errors';
import {
  type ScraperGetLongTermTwoFactorTokenResult,
  type ScraperLoginResult,
  type ScraperScrapingResult,
  type ScraperTwoFactorAuthTriggerResult,
} from './interface';
import { GET_CUSTOMER, GET_MOVEMENTS } from './one-zero-queries';

const HEBREW_WORDS_REGEX = /[\u0590-\u05FF][\u0590-\u05FF"'\-_ /\\]*[\u0590-\u05FF]/g;

const debug = getDebug('one-zero');

type Account = {
  accountId: string;
};

type Portfolio = {
  accounts: Array<Account>;
  portfolioId: string;
  portfolioNum: string;
};

type Customer = {
  customerId: string;
  portfolios?: Array<Portfolio> | null;
};

export type Category = {
  categoryId: number;
  dataSource: string;
  subCategoryId?: number | null;
};

export type Recurrence = {
  dataSource: string;
  isRecurrent: boolean;
};

type TransactionEnrichment = {
  categories?: Category[] | null;
  recurrences?: Recurrence[] | null;
};

type Transaction = {
  enrichment?: TransactionEnrichment | null;
  // TODO: Get installments information here
  // transactionDetails: TransactionDetails;
};

type Movement = {
  accountId: string;
  bankCurrencyAmount: string;
  bookingDate: string;
  conversionRate: string;
  creditDebit: string;
  description: string;
  isReversed: boolean;
  movementAmount: string;
  movementCurrency: string;
  movementId: string;
  movementReversedId?: string | null;
  movementTimestamp: string;
  movementType: string;
  portfolioId: string;
  runningBalance: string;
  transaction?: Transaction | null;
  valueDate: string;
};

type QueryPagination = { hasMore: boolean; cursor: string };

const IDENTITY_SERVER_URL = 'https://identity.tfd-bank.com/v1';

const GRAPHQL_API_URL = 'https://mobile.tfd-bank.com/mobile-graph/graphql';

type ScraperSpecificCredentials = { email: string; password: string } & (
  | {
      otpCodeRetriever: () => Promise<string>;
      phoneNumber: string;
    }
  | {
      otpLongTermToken: string;
    }
);

export default class OneZeroScraper extends BaseScraper<ScraperSpecificCredentials> {
  private otpContext?: string;

  private accessToken?: string;

  async triggerTwoFactorAuth(phoneNumber: string): Promise<ScraperTwoFactorAuthTriggerResult> {
    if (!phoneNumber.startsWith('+')) {
      return createGenericError(
        'A full international phone number starting with + and a three digit country code is required',
      );
    }

    try {
      debug('Fetching device token');
      const deviceTokenResponse = await fetchPost(`${IDENTITY_SERVER_URL}/devices/token`, {
        extClientId: 'mobile',
        os: 'Android',
      });

      const {
        resultData: { deviceToken },
      } = deviceTokenResponse;

      debug(`Sending OTP to phone number ${maskIdentifier(phoneNumber)}`);

      const otpPrepareResponse = await fetchPost(`${IDENTITY_SERVER_URL}/otp/prepare`, {
        factorValue: phoneNumber,
        deviceToken,
        otpChannel: 'SMS_OTP',
      });

      const {
        resultData: { otpContext },
      } = otpPrepareResponse;

      this.otpContext = otpContext;

      return {
        success: true,
      };
    } catch (error) {
      return createGenericError(error instanceof Error ? error.message : String(error));
    }
  }

  public async getLongTermTwoFactorToken(otpCode: string): Promise<ScraperGetLongTermTwoFactorTokenResult> {
    if (!this.otpContext) {
      return createGenericError('triggerOtp was not called before calling getPermenantOtpToken()');
    }

    try {
      debug('Requesting OTP token');
      const otpVerifyResponse = await fetchPost(`${IDENTITY_SERVER_URL}/otp/verify`, {
        otpContext: this.otpContext,
        otpCode,
      });

      const {
        resultData: { otpToken },
      } = otpVerifyResponse;
      return { success: true, longTermTwoFactorAuthToken: otpToken };
    } catch (error) {
      return createGenericError(error instanceof Error ? error.message : String(error));
    }
  }

  private async resolveOtpToken(
    credentials: ScraperSpecificCredentials,
  ): Promise<ScraperGetLongTermTwoFactorTokenResult> {
    if ('otpLongTermToken' in credentials) {
      if (!credentials.otpLongTermToken) {
        return createGenericError('Invalid otpLongTermToken');
      }
      return { success: true, longTermTwoFactorAuthToken: credentials.otpLongTermToken };
    }

    if (!credentials.otpCodeRetriever) {
      return {
        success: false,
        errorType: ScraperErrorTypes.TwoFactorRetrieverMissing,
        errorMessage: 'otpCodeRetriever is required when otpPermanentToken is not provided',
      };
    }

    if (!credentials.phoneNumber) {
      return createGenericError('phoneNumber is required when providing a otpCodeRetriever callback');
    }

    debug('Triggering user supplied otpCodeRetriever callback');
    const triggerResult = await this.triggerTwoFactorAuth(credentials.phoneNumber);

    if (!triggerResult.success) {
      return triggerResult;
    }

    const otpCode = await credentials.otpCodeRetriever();

    const otpTokenResult = await this.getLongTermTwoFactorToken(otpCode);
    if (!otpTokenResult.success) {
      return otpTokenResult;
    }

    return { success: true, longTermTwoFactorAuthToken: otpTokenResult.longTermTwoFactorAuthToken };
  }

  async login(credentials: ScraperSpecificCredentials): Promise<ScraperLoginResult> {
    try {
      const otpTokenResult = await this.resolveOtpToken(credentials);
      if (!otpTokenResult.success) {
        return otpTokenResult;
      }

      debug('Requesting id token');
      const getIdTokenResponse = await fetchPost(`${IDENTITY_SERVER_URL}/getIdToken`, {
        otpSmsToken: otpTokenResult.longTermTwoFactorAuthToken,
        email: credentials.email,
        pass: credentials.password,
        pinCode: '',
      });

      const {
        resultData: { idToken },
      } = getIdTokenResponse;

      debug('Requesting session token');

      const getSessionTokenResponse = await fetchPost(`${IDENTITY_SERVER_URL}/sessions/token`, {
        idToken,
        pass: credentials.password,
      });

      const {
        resultData: { accessToken },
      } = getSessionTokenResponse;

      this.accessToken = accessToken;

      return {
        success: true,
        persistentOtpToken: otpTokenResult.longTermTwoFactorAuthToken,
      };
    } catch (error) {
      return createGenericError(error instanceof Error ? error.message : String(error));
    }
  }

  private async fetchPortfolioMovements(portfolio: Portfolio, startDate: Date): Promise<TransactionsAccount> {
    // TODO: Find out if we need the other accounts, there seems to always be one
    const account = portfolio.accounts.find(Boolean);
    if (!account) {
      throw new Error(`Portfolio ${portfolio.portfolioNum} has no accounts`);
    }
    let cursor: string | null = null;
    const movements: Movement[] = [];

    while (!movements.length || new Date(movements[0].movementTimestamp) >= startDate) {
      debug(`Fetching transactions for account ${maskIdentifier(portfolio.portfolioNum)}...`);
      type MovementResponse = { movements?: { movements?: Array<Movement | null>; pagination?: QueryPagination } };
      const result: MovementResponse = await fetchGraphql<MovementResponse>(
        GRAPHQL_API_URL,
        GET_MOVEMENTS,
        {
          portfolioId: portfolio.portfolioId,
          accountId: account.accountId,
          language: 'HEBREW',
          pagination: {
            cursor,
            limit: 50,
          },
        },
        { authorization: `Bearer ${this.accessToken}` },
      );

      const newMovements: Movement[] = (result?.movements?.movements ?? []).filter((entry): entry is Movement =>
        Boolean(entry),
      );
      const pagination: QueryPagination | undefined = result?.movements?.pagination;
      const nextCursor: string | null = pagination?.cursor ?? null;
      if (!newMovements.length || (movements.length > 0 && nextCursor === cursor)) {
        debug('No new movements or cursor did not advance; stopping pagination');
        break;
      }

      movements.unshift(...newMovements);
      cursor = nextCursor;
      if (!pagination?.hasMore) {
        break;
      }
    }

    movements.sort((x, y) => new Date(x.movementTimestamp).valueOf() - new Date(y.movementTimestamp).valueOf());

    const matchingMovements = movements.filter(movement => new Date(movement.movementTimestamp) >= startDate);
    return {
      accountNumber: portfolio.portfolioNum,
      balance: !movements.length ? 0 : parseFloat(movements[movements.length - 1].runningBalance),
      txns: matchingMovements.map((movement): ScrapingTransaction => {
        const hasInstallments = movement.transaction?.enrichment?.recurrences?.some(x => x.isRecurrent);
        const modifier = movement.creditDebit === 'DEBIT' ? -1 : 1;
        const result: ScrapingTransaction = {
          identifier: movement.movementId,
          date: movement.valueDate,
          chargedAmount: +movement.movementAmount * modifier,
          chargedCurrency: movement.movementCurrency,
          originalAmount: +movement.movementAmount * modifier,
          originalCurrency: movement.movementCurrency,
          description: this.sanitizeHebrew(movement.description ?? ''),
          processedDate: movement.movementTimestamp,
          status: TransactionStatuses.Completed,
          type: hasInstallments ? TransactionTypes.Installments : TransactionTypes.Normal,
        };

        if (this.options?.includeRawTransaction) {
          result.rawTransaction = getRawTransaction(movement);
        }

        return result;
      }),
    };
  }

  /**
   * one zero hebrew strings are reversed with a unicode control character that forces display in LTR order
   * We need to remove the unicode control character, and then reverse hebrew substrings inside the string
   */
  private sanitizeHebrew(text: string) {
    if (!text.includes('\u202d')) {
      return text.trim();
    }

    const plainString = text.replace(/\u202d/gi, '').trim();
    const hebrewSubStringsRanges = [...plainString.matchAll(HEBREW_WORDS_REGEX)];
    const rangesToReverse = hebrewSubStringsRanges.map(str => ({ start: str.index!, end: str.index! + str[0].length }));
    const out = [];
    let index = 0;

    for (const { start, end } of rangesToReverse) {
      out.push(...plainString.substring(index, start));
      index += start - index;
      const reversed = [...plainString.substring(start, end)].reverse();
      out.push(...reversed);
      index += end - start;
    }

    out.push(...plainString.substring(index, plainString.length));

    return out.join('');
  }

  async fetchData(): Promise<ScraperScrapingResult> {
    if (!this.accessToken) {
      return createGenericError('login() was not called');
    }

    const defaultStartMoment = ilMoment().subtract(1, 'years').add(1, 'day');
    const startDate = this.options.startDate || defaultStartMoment.toDate();
    const startMoment = ilMoment.max(defaultStartMoment, ilMoment(startDate));

    debug('Fetching account list');
    const result = await fetchGraphql<{ customer: Array<Customer | null> }>(
      GRAPHQL_API_URL,
      GET_CUSTOMER,
      {},
      { authorization: `Bearer ${this.accessToken}` },
    );
    if (!Array.isArray(result?.customer) || result.customer.length === 0) {
      return createGenericError('No customer data found');
    }

    const portfolios = result.customer
      .flatMap(customer => customer?.portfolios ?? [])
      .filter(portfolio => (portfolio?.accounts?.filter(Boolean).length ?? 0) > 0);

    const { accounts, errors } = await scrapeAccounts(
      portfolios,
      portfolio => this.fetchPortfolioMovements(portfolio, startMoment.toDate()),
      { parallel: true, debugName: 'one-zero', label: portfolio => maskIdentifier(portfolio.portfolioNum) },
    );
    if (accounts.length === 0 && errors.length > 0) {
      throw new Error(errors[0]);
    }

    return {
      success: true,
      accounts,
    };
  }
}
