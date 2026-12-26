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

describe('Max stable transaction identifiers opt-in', () => {
  const options = { optInFeatures: ['max:stableTransactionIdentifier'] } as any;

  test('keeps the legacy ARN mapping when the opt-in is absent', () => {
    const txn = mapTransaction(
      scrapedTransaction({
        uid: 'uid-1',
        dealData: { arn: 'arn-1', authorizationNumber: 'auth-1' },
      }),
    );

    expect(txn.identifier).toBe('arn-1');
  });

  test('uses uid for pending and completed transactions so identifiers stay stable and distinct', () => {
    const pending = mapTransaction(
      scrapedTransaction({ paymentDate: undefined, uid: 'uid-1', dealData: { arn: 'arn-1' } }),
      options,
    );
    const completed = mapTransaction(scrapedTransaction({ uid: 'uid-1', dealData: { arn: 'arn-1' } }), options);
    const otherPending = mapTransaction(
      scrapedTransaction({ paymentDate: undefined, uid: 'uid-2', dealData: { arn: 'arn-1' } }),
      options,
    );

    expect(pending.identifier).toBe('uid-1');
    expect(completed.identifier).toBe('uid-1');
    expect(otherPending.identifier).toBe('uid-2');
  });

  test('normalizes numeric and string identifier values to the same string', () => {
    const pending = mapTransaction(scrapedTransaction({ paymentDate: undefined, uid: 123 }), options);
    const completed = mapTransaction(scrapedTransaction({ uid: '123' }), options);

    expect(pending.identifier).toBe('123');
    expect(completed.identifier).toBe('123');
  });

  test('falls back to the authorization number, then ARN, while ignoring placeholders', () => {
    expect(
      mapTransaction(
        scrapedTransaction({ uid: '  ', dealData: { arn: 'arn-1', authorizationNumber: 'auth-1' } }),
        options,
      ).identifier,
    ).toBe('auth-1');
    expect(
      mapTransaction(
        scrapedTransaction({ uid: 0, dealData: { arn: 'arn-1', authorizationNumber: '000-000' } }),
        options,
      ).identifier,
    ).toBe('arn-1');
    expect(
      mapTransaction(
        scrapedTransaction({ uid: '00000000-0000-0000-0000-000000000000', dealData: { arn: 'arn-1' } }),
        options,
      ).identifier,
    ).toBe('arn-1');
  });

  test('does not turn placeholder-only identifiers into identifiers', () => {
    const txn = mapTransaction(
      scrapedTransaction({ uid: '0', dealData: { arn: '0000', authorizationNumber: null } }),
      options,
    );

    expect(txn.identifier).toBeUndefined();
  });

  test('keeps installment identifiers distinct and preserves the suffix', () => {
    const first = mapTransaction(scrapedTransaction({ uid: 'uid-9', comments: 'תשלום 1 מתוך 3' }), options);
    const second = mapTransaction(scrapedTransaction({ uid: 'uid-9', comments: 'תשלום 2 מתוך 3' }), options);

    expect(first.identifier).toBe('uid-9_1');
    expect(second.identifier).toBe('uid-9_2');
  });
});
