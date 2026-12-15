import { type Page } from 'puppeteer';
import { CompanyTypes, SCRAPERS } from '../definitions';
import { extendAsyncTimeout, getTestsConfig, maybeTestCompanyAPI } from '../tests/tests-utils';
import { LoginResults } from './base-scraper-with-browser';
import ExcellenceScraper, { detectOtpChallenge, mapBalancesToAccount } from './excellence';
import { type ScraperOptions } from './interface';

const COMPANY_ID = 'excellence';
const testsConfig = getTestsConfig();

// ---------------------------------------------------------------------------
// Minimal mock balances response (matches the §7.4 live-capture shape)
// ---------------------------------------------------------------------------
const MOCK_BALANCES_RESPONSE = {
  View: {
    Account: {
      OnlineValue: 150000.5,
      OnlineCash: 5000.25,
      CurrencyCode: 'ILS',
      BalanceCacheDate: '2026-06-24T10:00:00Z',
      AccountPosition: {
        Balance: [
          {
            EquityNumber: 1234,
            OnlineNV: 100,
            LastRate: 50.5,
            OnlineVL: 5050,
            OnlineNisVL: 5050,
            AveragePrice: 48.0,
            AveragePriceProfitLoss: 250,
            AveragePriceProfitLossPercentage: 5.21,
            CurrencyCode: 'ILS',
          },
          {
            EquityNumber: 5678,
            OnlineNV: 10,
            BaseRate: 120.0, // no LastRate — should fall back to BaseRate
            OnlineVL: 1200,
            OnlineNisVL: 4200,
            AveragePrice: 115.0,
            AveragePriceProfitLoss: 50,
            AveragePriceProfitLossPercentage: 4.35,
            CurrencyCode: 'USD',
          },
        ],
      },
    },
    Meta: {
      Security: [
        {
          '-Key': 1234,
          HebName: 'מניית בדיקה',
          EngName: 'Test Stock',
          Symbol: 'TST',
          HebSymbol: 'בדיקה',
          ItemType: '1', // stock
          IsEtf: false,
        },
        {
          '-Key': 5678,
          HebName: null,
          EngName: 'US Bond Fund',
          Symbol: null,
          EngSymbol: 'UBND',
          ItemType: '2', // bond
          IsEtf: false,
        },
      ],
    },
  },
};

// ---------------------------------------------------------------------------
// Registration / SCRAPERS metadata
// ---------------------------------------------------------------------------
describe('Excellence scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout();
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS[CompanyTypes.excellence]).toBeDefined();
    expect(SCRAPERS[CompanyTypes.excellence].name).toBe('Excellence');
    expect(SCRAPERS[CompanyTypes.excellence].loginFields).toContain('username');
    expect(SCRAPERS[CompanyTypes.excellence].loginFields).toContain('password');
  });

  // ---------------------------------------------------------------------------
  // mapBalancesToAccount unit tests
  // ---------------------------------------------------------------------------
  describe('mapBalancesToAccount', () => {
    test('maps the account total, currency and an empty txns list', () => {
      const result = mapBalancesToAccount('00-000000', MOCK_BALANCES_RESPONSE);

      expect(result.accountNumber).toBe('00-000000');
      expect(result.balance).toBe(150000.5); // OnlineValue, which includes cash
      expect(result.currency).toBe('ILS');
      expect(result.savingsAccount).toBe(true);
      expect(result.txns).toEqual([]);
    });

    test('maps holdings to securities using the Meta join on EquityNumber / -Key', () => {
      const result = mapBalancesToAccount('00-000000', MOCK_BALANCES_RESPONSE);

      expect(result.securities).toEqual([
        {
          name: 'מניית בדיקה', // HebName takes priority
          symbol: 'TST',
          volume: 100,
          value: 5050,
          currency: 'ILS',
          profitLoss: 250,
          changePercentage: 5.21,
        },
        {
          name: 'US Bond Fund', // EngName fallback for a null HebName
          symbol: 'UBND', // EngSymbol fallback for a null Symbol
          volume: 10,
          value: 1200, // OnlineVL, in the holding's own currency
          currency: 'USD',
          profitLoss: 50,
          changePercentage: 4.35,
        },
      ]);
    });

    test('handles a single Balance object (non-array)', () => {
      const singleBalance = {
        View: {
          ...MOCK_BALANCES_RESPONSE.View,
          Account: {
            ...MOCK_BALANCES_RESPONSE.View.Account,
            AccountPosition: {
              Balance: MOCK_BALANCES_RESPONSE.View.Account.AccountPosition.Balance[0],
            },
          },
          Meta: {
            Security: MOCK_BALANCES_RESPONSE.View.Meta.Security[0],
          },
        },
      };

      const result = mapBalancesToAccount('00-000000', singleBalance);
      expect(result.securities).toHaveLength(1);
      expect(result.securities![0].symbol).toBe('TST');
    });

    test('handles empty/missing balances', () => {
      const empty = { View: { Account: { CurrencyCode: 'ILS' }, Meta: { Security: [] } } };
      const result = mapBalancesToAccount('00-000000', empty);
      expect(result.securities).toEqual([]);
      expect(result.balance).toBe(0);
      expect(result.accountNumber).toBe('00-000000');
    });

    test('falls back to the security number as symbol, with no name, when Meta is missing', () => {
      const noMeta = {
        View: {
          ...MOCK_BALANCES_RESPONSE.View,
          Meta: { Security: [] },
        },
      };
      const result = mapBalancesToAccount('00-000000', noMeta);
      expect(result.securities![0].symbol).toBe('1234');
      expect(result.securities![0].name).toBeUndefined();
    });

    test('sums holdings when the account total is missing', () => {
      const noTotal = {
        View: {
          ...MOCK_BALANCES_RESPONSE.View,
          Account: { ...MOCK_BALANCES_RESPONSE.View.Account, OnlineValue: undefined },
        },
      };
      expect(mapBalancesToAccount('00-000000', noTotal).balance).toBe(5050 + 1200);
    });
  });

  // ---------------------------------------------------------------------------
  // detectOtpChallenge unit tests
  // ---------------------------------------------------------------------------
  describe('detectOtpChallenge', () => {
    test('returns false when page is undefined', async () => {
      await expect(detectOtpChallenge(undefined)).resolves.toBe(false);
    });

    test('returns true when an OTP input is found', async () => {
      const mockPage: Pick<Page, '$'> = {
        $: jest.fn().mockImplementation((selector: string) => {
          if (selector === 'input[type="tel"]') return Promise.resolve({});
          return Promise.resolve(null);
        }),
      };
      await expect(detectOtpChallenge(mockPage as unknown as Page)).resolves.toBe(true);
    });

    test('returns false when no OTP elements are found', async () => {
      const mockPage: Pick<Page, '$'> = {
        $: jest.fn().mockResolvedValue(null),
      };
      await expect(detectOtpChallenge(mockPage as unknown as Page)).resolves.toBe(false);
    });

    test('returns false when page.$ throws', async () => {
      const mockPage: Pick<Page, '$'> = {
        $: jest.fn().mockRejectedValue(new Error('context destroyed')),
      };
      await expect(detectOtpChallenge(mockPage as unknown as Page)).resolves.toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // getLoginOptions — possibleResults sanity check (no browser required)
  // ---------------------------------------------------------------------------
  describe('getLoginOptions possibleResults', () => {
    function buildScraper() {
      return new ExcellenceScraper({
        companyId: CompanyTypes.excellence,
        startDate: new Date(),
      } as unknown as ScraperOptions);
    }

    test('Success result matches /app URL pattern', () => {
      const loginOptions = buildScraper().getLoginOptions({ username: 'u', password: 'p' });
      const successConditions = loginOptions.possibleResults[LoginResults.Success];
      expect(Array.isArray(successConditions)).toBe(true);

      const pattern = successConditions![0] as RegExp;
      expect(pattern).toBeInstanceOf(RegExp);
      expect(pattern.test('https://extradepro.xnes.co.il/app')).toBe(true);
      expect(pattern.test('https://extradepro.xnes.co.il/login')).toBe(false);
    });

    test('TwoFactorRetrieverMissing has a function detector', () => {
      const loginOptions = buildScraper().getLoginOptions({ username: 'u', password: 'p' });
      const tfConditions = loginOptions.possibleResults[LoginResults.TwoFactorRetrieverMissing];
      expect(Array.isArray(tfConditions)).toBe(true);
      expect(typeof tfConditions![0]).toBe('function');
    });
  });

  // ---------------------------------------------------------------------------
  // Real-API gated test (requires testsConfig.credentials.excellence)
  // ---------------------------------------------------------------------------
  maybeTestCompanyAPI(COMPANY_ID)('should scrape investment accounts', async () => {
    const options = {
      ...testsConfig.options,
      companyId: COMPANY_ID,
    };

    const scraper = new ExcellenceScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.excellence);

    expect(result).toBeDefined();
    const error = `${result.errorType ?? ''} ${result.errorMessage ?? ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBe(true);
    expect(Array.isArray(result.accounts)).toBe(true);
    for (const account of result.accounts!) {
      expect(typeof account.accountNumber).toBe('string');
      expect(typeof account.balance).toBe('number');
      expect(Array.isArray(account.securities)).toBe(true);
      for (const security of account.securities!) {
        expect(typeof security.symbol).toBe('string');
        expect(typeof security.volume).toBe('number');
        expect(typeof security.value).toBe('number');
      }
    }
  });
});
