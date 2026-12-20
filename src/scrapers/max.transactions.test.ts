import { TransactionStatuses, TransactionTypes } from '../transactions';
import { type ScrapedTransaction, mapTransaction } from './max';

function scrapedTransaction(overrides: Partial<ScrapedTransaction> = {}): ScrapedTransaction {
  return {
    shortCardNumber: '1234',
    paymentDate: '2026-01-03T00:00:00Z',
    purchaseDate: '2026-01-01T10:00:00Z',
    actualPaymentAmount: '100',
    paymentCurrency: 376,
    originalCurrency: 'ILS',
    originalAmount: 100,
    planName: 'רגילה',
    planTypeId: 1,
    comments: '',
    merchantName: 'Shop',
    categoryId: 1,
    ...overrides,
  };
}

describe('Max mapTransaction', () => {
  test('treats a missing paymentDate as a pending transaction dated at purchase time', () => {
    const txn = mapTransaction(scrapedTransaction({ paymentDate: undefined }));

    expect(txn.status).toBe(TransactionStatuses.Pending);
    expect(txn.date).toBe('2026-01-01T10:00:00.000Z');
    expect(txn.processedDate).toBe('2026-01-01T10:00:00.000Z');
    expect(txn.type).toBe(TransactionTypes.Normal);
    expect(txn.chargedAmount).toBe(-100);
  });

  test('keeps a completed transaction dated at paymentDate', () => {
    const txn = mapTransaction(scrapedTransaction());

    expect(txn.status).toBe(TransactionStatuses.Completed);
    expect(txn.date).toBe('2026-01-01T10:00:00.000Z');
    expect(txn.processedDate).toBe('2026-01-03T00:00:00.000Z');
  });

  test('falls back to purchaseDate when paymentDate is invalid', () => {
    const txn = mapTransaction(scrapedTransaction({ paymentDate: 'not-a-date' }));

    expect(txn.status).toBe(TransactionStatuses.Completed);
    expect(txn.processedDate).toBe('2026-01-01T10:00:00.000Z');
  });
});
