import moment from 'moment';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { getExtraScrapTransaction } from './base-isracard-amex';

const options = { servicesUrl: 'https://example.test/services' };

const transaction = {
  type: TransactionTypes.Normal,
  identifier: 123,
  date: '2026-02-01T00:00:00.000Z',
  processedDate: '2026-03-01T00:00:00.000Z',
  originalAmount: -100,
  originalCurrency: 'ILS',
  chargedAmount: -100,
  chargedCurrency: 'ILS',
  description: 'Shop',
  memo: '',
  status: TransactionStatuses.Completed,
};

describe('Isracard extra scrap error handling', () => {
  test('keeps the original transaction when extra scrap returns a server error', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue(['server error', 500]),
    };

    const result = await getExtraScrapTransaction(page as any, options as any, moment('2026-01-01'), 0, transaction);

    expect(result).toEqual(transaction);
  });
});

describe('Isracard Bit transfer recipient memo opt-in', () => {
  const bitDetails = {
    PirteyIska_204Bean: {
      sector: '     העברת כספים ביט     ',
      supplierName: 'העברה בBIT          ',
      motavName: '                 ישראל ישראלי',
      reasonOfTransaction: '                       ',
    },
  };

  function pageWith(details: unknown) {
    return {
      evaluate: jest.fn().mockResolvedValue([JSON.stringify(details), 200]),
    };
  }

  const bitTransaction = { ...transaction, description: 'העברה בBIT', memo: '' };
  const featureOptions = { optInFeatures: ['isracard-amex:bitTransferRecipientMemo'] } as any;

  test('keeps the existing empty memo when the opt-in is absent', async () => {
    const result = await getExtraScrapTransaction(
      pageWith(bitDetails) as any,
      options as any,
      moment('2026-01-01'),
      0,
      bitTransaction,
    );

    expect(result.memo).toBe('');
    expect(result.category).toBe('העברת כספים ביט');
  });

  test('fills memo with the trimmed Bit recipient when opted in', async () => {
    const result = await getExtraScrapTransaction(
      pageWith(bitDetails) as any,
      options as any,
      moment('2026-01-01'),
      0,
      bitTransaction,
      featureOptions,
    );

    expect(result.memo).toBe('ישראל ישראלי');
    expect(result.category).toBe('העברת כספים ביט');
  });

  test('does not treat a non-Bit transaction as a Bit transfer', async () => {
    const nonBit = {
      PirteyIska_204Bean: {
        sector: '     מזון וסופרמרקטים     ',
        supplierName: 'שופרסל',
        motavName: '                 ישראל ישראלי',
      },
    };

    const result = await getExtraScrapTransaction(
      pageWith(nonBit) as any,
      options as any,
      moment('2026-01-01'),
      0,
      { ...transaction, description: 'קניות' },
      featureOptions,
    );

    expect(result.memo).toBe('');
  });

  test('does not misclassify insurance descriptions that contain the letters ביט', async () => {
    const insurance = {
      PirteyIska_204Bean: {
        sector: '     ביטוח     ',
        supplierName: 'ביטוח לאומי',
        motavName: '                 ישראל ישראלי',
      },
    };

    const result = await getExtraScrapTransaction(
      pageWith(insurance) as any,
      options as any,
      moment('2026-01-01'),
      0,
      { ...transaction, description: 'ביטוח לאומי' },
      featureOptions,
    );

    expect(result.memo).toBe('');
  });

  test('preserves an existing memo and ignores blank recipients', async () => {
    const withMemo = await getExtraScrapTransaction(
      pageWith(bitDetails) as any,
      options as any,
      moment('2026-01-01'),
      0,
      { ...bitTransaction, memo: 'Existing memo' },
      featureOptions,
    );
    expect(withMemo.memo).toBe('Existing memo');

    const blankRecipient = await getExtraScrapTransaction(
      pageWith({
        PirteyIska_204Bean: {
          sector: 'העברת כספים ביט',
          supplierName: 'העברה בBIT',
          motavName: '        ',
        },
      }) as any,
      options as any,
      moment('2026-01-01'),
      0,
      bitTransaction,
      featureOptions,
    );
    expect(blankRecipient.memo).toBe('');
  });

  test('recognizes Hebrew-only Bit descriptions', async () => {
    for (const description of ['העברה בביט', 'העברה מביט', 'העברה ל-ביט.', 'העברה ביט']) {
      const hebrewOnly = {
        PirteyIska_204Bean: {
          sector: 'העברת כספים ביט',
          supplierName: description,
          motavName: '  דנה כהן  ',
        },
      };

      const result = await getExtraScrapTransaction(
        pageWith(hebrewOnly) as any,
        options as any,
        moment('2026-01-01'),
        0,
        { ...bitTransaction, description },
        featureOptions,
      );

      expect(result.memo).toBe('דנה כהן');
    }
  });
});
