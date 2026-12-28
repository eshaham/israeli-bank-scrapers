import { ilMoment } from '../helpers/dates';
import { getDebug } from '../helpers/debug';
import { waitUntilElementFound } from '../helpers/elements-interactions';
import { fetchPostWithinPage } from '../helpers/fetch';
import { sleep } from '../helpers/waiting';
import { getRawTransaction } from '../helpers/transactions';
import { type Transaction, TransactionStatuses, TransactionTypes } from '../transactions';
import { BaseScraperWithBrowser, type LoginOptions, LoginResults } from './base-scraper-with-browser';
import { ScraperErrorTypes } from './errors';
import { type ScraperOptions, type ScraperScrapingResult } from './interface';

const BASE_URL = 'https://www.behatsdaa.org.il';
const LOGIN_URL = `${BASE_URL}/login`;
const PURCHASE_HISTORY_URL = 'https://back.behatsdaa.org.il/api/purchases/purchaseHistory';

const debug = getDebug('behatsdaa');

type ScraperSpecificCredentials = { id: string; password: string };

type Variant = {
  name: string;
  variantName: string;
  customerPrice: number;
  orderDate: string; // ISO timestamp with no timezone
  tTransactionID: string;
};

type PurchaseHistoryResponse = {
  data?: {
    errorDescription?: string;
    memberId: string;
    variants: Variant[];
  };
  errorDescription?: string;
};

export function variantToTransaction(variant: Variant, options?: ScraperOptions): Transaction {
  // The price is positive, make it negative as it's an expense
  const originalAmount = -variant.customerPrice;
  const orderDate = ilMoment(variant.orderDate).toISOString();
  const result: Transaction = {
    type: TransactionTypes.Normal,
    identifier: variant.tTransactionID,
    date: orderDate,
    processedDate: orderDate,
    originalAmount,
    originalCurrency: 'ILS',
    chargedAmount: originalAmount,
    chargedCurrency: 'ILS',
    description: variant.name,
    status: TransactionStatuses.Completed,
    memo: variant.variantName,
  };

  if (options?.includeRawTransaction) {
    result.rawTransaction = getRawTransaction(variant);
  }

  return result;
}

class BehatsdaaScraper extends BaseScraperWithBrowser<ScraperSpecificCredentials> {
  public getLoginOptions(credentials: ScraperSpecificCredentials): LoginOptions {
    return {
      loginUrl: LOGIN_URL,
      fields: [
        { selector: '#loginId', value: credentials.id },
        { selector: '#loginPassword', value: credentials.password },
      ],
      checkReadiness: async () => {
        await Promise.all([
          waitUntilElementFound(this.page, '#loginPassword'),
          waitUntilElementFound(this.page, '#loginId'),
        ]);
      },
      possibleResults: {
        [LoginResults.Success]: [`${BASE_URL}/`],
        [LoginResults.InvalidPassword]: [
          async options => {
            const page = options?.page;
            if (!page) {
              return false;
            }
            return !!(await page.$('.custom-input-error-label'));
          },
        ],
      },
      submitButtonSelector: async () => {
        await sleep(1000);
        debug('Trying to find submit button');
        const button = await this.page.$('xpath=//button[contains(., "התחברות")]');
        if (!button) {
          throw new Error('Login submit button not found');
        }
        debug('Submit button found');
        await button.click();
      },
    };
  }

  async fetchData(): Promise<ScraperScrapingResult> {
    const token = await this.page.evaluate(() => window.localStorage.getItem('userToken'));
    if (!token) {
      debug('Token not found in local storage');
      return {
        success: false,
        errorType: ScraperErrorTypes.Generic,
        errorMessage: 'TokenNotFound',
      };
    }

    const body = {
      FromDate: ilMoment(this.options.startDate).format('YYYY-MM-DDTHH:mm:ss'),
      ToDate: ilMoment().format('YYYY-MM-DDTHH:mm:ss'),
      BenefitStatusId: null,
    };

    debug('Fetching data');

    const res = await fetchPostWithinPage<PurchaseHistoryResponse>(this.page, PURCHASE_HISTORY_URL, body, {
      authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      organizationid: '20',
    });

    debug('Data fetched');

    const errorMessage = res?.errorDescription || res?.data?.errorDescription;
    if (errorMessage) {
      debug('Error fetching data', errorMessage);
      return { success: false, errorType: ScraperErrorTypes.Generic, errorMessage };
    }

    if (!res?.data) {
      debug('No data found');
      return { success: false, errorType: ScraperErrorTypes.Generic, errorMessage: 'NoData' };
    }

    debug('Data fetched successfully');
    const variants = Array.isArray(res.data.variants)
      ? res.data.variants.filter(variant => Boolean(variant?.orderDate) && ilMoment(variant.orderDate).isValid())
      : [];
    return {
      success: true,
      accounts: [
        {
          accountNumber: res.data.memberId ?? '',
          txns: variants.map(variant => variantToTransaction(variant, this.options)),
        },
      ],
    };
  }
}

export default BehatsdaaScraper;
