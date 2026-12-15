import { SCRAPERS } from '../definitions';
import { exportTransactions, extendAsyncTimeout, getTestsConfig, maybeTestCompanyAPI } from '../tests/tests-utils';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { LoginResults } from './base-scraper-with-browser';
import VisaCalScraper, {
  convertParsedDataToTransactions,
  TrnTypeCode,
  type CardPendingTransactionDetails,
  type CardTransactionDetails,
  type ScrapedTransaction,
} from './visa-cal';

const COMPANY_ID = 'visaCal'; // TODO this property should be hard-coded in the provider
const testsConfig = getTestsConfig();

describe('VisaCal legacy scraper', () => {
  beforeAll(() => {
    extendAsyncTimeout(); // The default timeout is 5 seconds per async test, this function extends the timeout value
  });

  test('should expose login fields in scrapers constant', () => {
    expect(SCRAPERS.visaCal).toBeDefined();
    expect(SCRAPERS.visaCal.loginFields).toContain('username');
    expect(SCRAPERS.visaCal.loginFields).toContain('password');
  });

  maybeTestCompanyAPI(COMPANY_ID, config => config.companyAPI.invalidPassword)(
    'should fail on invalid user/password"',
    async () => {
      const options = {
        ...testsConfig.options,
        companyId: COMPANY_ID,
      };

      const scraper = new VisaCalScraper(options);

      const result = await scraper.scrape({ username: '971sddksmsl', password: '3f3ssdkSD3d' });

      expect(result).toBeDefined();
      expect(result.success).toBeFalsy();
      expect(result.errorType).toBe(LoginResults.InvalidPassword);
    },
  );

  maybeTestCompanyAPI(COMPANY_ID)('should scrape transactions"', async () => {
    const options = {
      ...testsConfig.options,
      companyId: COMPANY_ID,
    };

    const scraper = new VisaCalScraper(options);
    const result = await scraper.scrape(testsConfig.credentials.visaCal);
    expect(result).toBeDefined();
    const error = `${result.errorType || ''} ${result.errorMessage || ''}`.trim();
    expect(error).toBe('');
    expect(result.success).toBeTruthy();
    // uncomment to test multiple accounts
    // expect(result?.accounts?.length).toEqual(2)
    exportTransactions(COMPANY_ID, result.accounts || []);
  });
});

function createMockTransaction(overrides: Partial<ScrapedTransaction> = {}): ScrapedTransaction {
  return {
    amtBeforeConvAndIndex: 100,
    branchCodeDesc: 'Groceries',
    cashAccManagerName: null,
    cashAccountManager: null,
    cashAccountTrnAmt: 0,
    chargeExternalToCardComment: '',
    comments: [],
    curPaymentNum: 0,
    debCrdCurrencySymbol: '₪',
    debCrdDate: '2026-02-02T00:00:00',
    debitSpreadInd: false,
    discountAmount: null,
    discountReason: null,
    immediateComments: [],
    isImmediateCommentInd: false,
    isImmediateHHKInd: false,
    isMargarita: false,
    isSpreadPaymenstAbroad: false,
    linkedComments: [],
    merchantAddress: '',
    merchantName: 'Test Merchant',
    merchantPhoneNo: '',
    numOfPayments: 0,
    onGoingTransactionsComment: '',
    refundInd: false,
    roundingAmount: null,
    roundingReason: null,
    tokenInd: 0,
    tokenNumberPart4: '',
    transCardPresentInd: true,
    transTypeCommentDetails: [],
    trnAmt: 100,
    trnCurrencySymbol: '₪',
    trnExacWay: 0,
    trnIntId: '100001',
    trnNumaretor: 1,
    trnPurchaseDate: '2026-01-15T00:00:00',
    trnType: 'רגילה',
    trnTypeCode: TrnTypeCode.regular,
    walletProviderCode: 0,
    walletProviderDesc: '',
    earlyPaymentInd: false,
    ...overrides,
  };
}

function createMockCardDetails(transactions: ScrapedTransaction[]): CardTransactionDetails {
  return {
    title: '',
    statusCode: 1,
    statusDescription: '',
    statusTitle: '',
    result: {
      blockedCardInd: false,
      bankAccounts: [
        {
          bankAccountNum: '123456',
          bankName: 'Test Bank',
          choiceExternalTransactions: null,
          currentBankAccountInd: true,
          immidiateDebits: { totalDebits: [], debitDays: [] },
          debitDates: [
            {
              basketAmountComment: null,
              choiceHHKDebit: 0,
              date: '2026-02-02T00:00:00',
              debitReason: null,
              fixDebitAmount: 0,
              fromPurchaseDate: '2026-01-01T00:00:00',
              isChoiceRepaiment: false,
              toPurchaseDate: '2026-01-31T00:00:00',
              totalBasketAmount: 0,
              totalDebits: [],
              transactions,
            },
          ],
        },
      ],
    },
  };
}

describe('convertParsedDataToTransactions', () => {
  test('appends installment number to identifier for installments and keeps bare trnIntId for non-installments', () => {
    const installment1 = createMockTransaction({
      trnIntId: '987654',
      trnTypeCode: TrnTypeCode.installments,
      numOfPayments: 2,
      curPaymentNum: 1,
      debCrdDate: '2026-02-02T00:00:00',
    });
    const installment2 = createMockTransaction({
      trnIntId: '987654',
      trnTypeCode: TrnTypeCode.installments,
      numOfPayments: 2,
      curPaymentNum: 2,
      debCrdDate: '2026-03-02T00:00:00',
    });
    const regular = createMockTransaction({
      trnIntId: '111222',
      trnTypeCode: TrnTypeCode.regular,
      numOfPayments: 0,
      curPaymentNum: 0,
    });

    const pendingData: CardPendingTransactionDetails = {
      title: '',
      statusCode: 1,
      statusDescription: '',
      statusTitle: '',
      result: {
        cardsList: [
          {
            cardUniqueID: 'card-1',
            authDetalisList: [
              {
                merchantID: 'm1',
                merchantName: 'Pending Merchant',
                trnPurchaseDate: '2026-01-20T00:00:00',
                walletTranInd: 0,
                transactionsOrigin: 0,
                trnAmt: 50,
                tpaApprovalAmount: null,
                trnCurrencySymbol: '₪',
                trnTypeCode: TrnTypeCode.regular,
                trnType: 'רגילה',
                branchCodeDesc: 'Other',
                transCardPresentInd: true,
                j5Indicator: '',
                numberOfPayments: 0,
                firstPaymentAmount: 0,
                transTypeCommentDetails: [],
              },
            ],
          },
        ],
      },
    };

    const transactions = convertParsedDataToTransactions(
      [createMockCardDetails([installment1, installment2, regular])],
      pendingData,
    );

    expect(transactions).toHaveLength(4);

    const [pendingTx, tx1, tx2, regularTx] = transactions;

    expect(pendingTx.status).toBe(TransactionStatuses.Pending);
    expect(pendingTx.identifier).toBeUndefined();

    expect(tx1.type).toBe(TransactionTypes.Installments);
    expect(tx1.identifier).toBe('987654_1');
    expect(tx1.installments).toEqual({ number: 1, total: 2 });

    expect(tx2.type).toBe(TransactionTypes.Installments);
    expect(tx2.identifier).toBe('987654_2');
    expect(tx2.installments).toEqual({ number: 2, total: 2 });
    expect(tx1.identifier).not.toBe(tx2.identifier);

    expect(regularTx.type).toBe(TransactionTypes.Normal);
    expect(regularTx.identifier).toBe('111222');
    expect(regularTx.installments).toBeUndefined();
  });
});
