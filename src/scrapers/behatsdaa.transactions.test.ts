import { ISO_DATE_REGEX } from '../constants';
import { TransactionStatuses, TransactionTypes } from '../transactions';
import { variantToTransaction } from './behatsdaa';

describe('Behatsdaa transaction conversion', () => {
  test('serializes date and processedDate as ISO timestamps', () => {
    const transaction = variantToTransaction({
      name: 'Gift card',
      variantName: 'E-voucher',
      customerPrice: 12.5,
      orderDate: '2026-12-15T10:30:00',
      tTransactionID: 'txn-123',
    });

    expect(transaction.date).toMatch(ISO_DATE_REGEX);
    expect(transaction.processedDate).toMatch(ISO_DATE_REGEX);
    expect(new Date(transaction.date).toISOString()).toBe(transaction.date);
    expect(new Date(transaction.processedDate).toISOString()).toBe(transaction.processedDate);
    expect(transaction).toEqual(
      expect.objectContaining({
        type: TransactionTypes.Normal,
        status: TransactionStatuses.Completed,
        identifier: 'txn-123',
        description: 'Gift card',
        memo: 'E-voucher',
        originalAmount: -12.5,
        originalCurrency: 'ILS',
        chargedAmount: -12.5,
        chargedCurrency: 'ILS',
      }),
    );
  });

  test('includes the raw variant only when requested', () => {
    const variant = {
      name: 'Gift card',
      variantName: 'E-voucher',
      customerPrice: 12.5,
      orderDate: '2026-12-15T10:30:00',
      tTransactionID: 'txn-123',
    };

    expect(variantToTransaction(variant).rawTransaction).toBeUndefined();
    expect(variantToTransaction(variant, { includeRawTransaction: true } as any).rawTransaction).toEqual(variant);
  });
});
