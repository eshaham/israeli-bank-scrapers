import { ISO_DATE_REGEX } from '../constants';
import { convertTransactions } from './base-isracard-amex';

describe('Isracard/Amex convertTransactions date fallbacks', () => {
  test('falls back to the purchase date and supplier name when outbound fields are missing', () => {
    const transaction = convertTransactions(
      [
        {
          dealSumType: '2',
          voucherNumberRatz: '123',
          voucherNumberRatzOutbound: '456',
          dealSumOutbound: 100,
          dealSum: 100,
          paymentSum: 100,
          paymentSumOutbound: 100,
          fullPurchaseDate: '01/02/2026',
          fullPurchaseDateOutbound: undefined,
          fullPaymentDate: undefined,
          fullSupplierNameHeb: 'Shop',
          fullSupplierNameOutbound: undefined,
          currencyId: 'ILS',
          currentPaymentCurrency: 'ILS',
          moreInfo: '',
        } as any,
      ],
      '2026-03-01T00:00:00.000Z',
    );

    expect(transaction).toHaveLength(1);
    expect(transaction[0].date).toMatch(ISO_DATE_REGEX);
    expect(transaction[0].processedDate).toBe('2026-03-01T00:00:00.000Z');
    expect(transaction[0].description).toBe('Shop');
    expect(transaction[0].originalAmount).toBe(-100);
  });

  test('falls back to the supplied processedDate when fullPaymentDate is invalid', () => {
    const transaction = convertTransactions(
      [
        {
          dealSumType: '2',
          voucherNumberRatz: '123',
          voucherNumberRatzOutbound: '456',
          dealSumOutbound: undefined,
          dealSum: 100,
          paymentSum: 100,
          paymentSumOutbound: 100,
          fullPurchaseDate: '01/02/2026',
          fullPurchaseDateOutbound: undefined,
          fullPaymentDate: 'not-a-date',
          fullSupplierNameHeb: 'Shop',
          fullSupplierNameOutbound: undefined,
          currencyId: 'ILS',
          currentPaymentCurrency: 'ILS',
          moreInfo: '',
        } as any,
      ],
      '2026-03-01T00:00:00.000Z',
    );

    expect(transaction[0].processedDate).toBe('2026-03-01T00:00:00.000Z');
  });

  test('skips null transaction entries in partial responses', () => {
    expect(convertTransactions([null, undefined] as any, '2026-03-01T00:00:00.000Z')).toEqual([]);
  });

  test('drops a transaction when neither purchase date is present', () => {
    const transaction = convertTransactions(
      [
        {
          dealSumType: '2',
          voucherNumberRatz: '123',
          voucherNumberRatzOutbound: '456',
          dealSumOutbound: undefined,
          dealSum: 100,
          paymentSum: 100,
          paymentSumOutbound: 100,
          fullPurchaseDate: undefined,
          fullPurchaseDateOutbound: undefined,
          fullPaymentDate: undefined,
          fullSupplierNameHeb: 'Shop',
          fullSupplierNameOutbound: undefined,
          currencyId: 'ILS',
          currentPaymentCurrency: 'ILS',
          moreInfo: '',
        } as any,
      ],
      '2026-03-01T00:00:00.000Z',
    );

    expect(transaction).toEqual([]);
  });
});
