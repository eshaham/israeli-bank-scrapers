import { TransactionStatuses } from '../transactions';
import { getTransactionIdentifier } from './base-beinleumi-group';

type ScrapedTransactionForIdentifierTest = Parameters<typeof getTransactionIdentifier>[0];

const accountNumber = '127_1234';

// Every value here is invented; no real account data is used.
function createRow(overrides: Partial<ScrapedTransactionForIdentifierTest> = {}): ScrapedTransactionForIdentifierTest {
  return {
    reference: '90000001',
    date: '01/03/2026',
    credit: '100.5',
    debit: '',
    description: 'invented transfer description',
    status: TransactionStatuses.Completed,
    ...overrides,
  };
}

describe('Beinleumi group getTransactionIdentifier', () => {
  describe('by default (legacy identifier)', () => {
    test('should return undefined when the bank sends no reference', () => {
      expect(getTransactionIdentifier(createRow({ reference: '' }))).toBeUndefined();
    });

    test('should return the numeric reference', () => {
      expect(getTransactionIdentifier(createRow({ reference: '90000001' }))).toBe(90000001);
    });

    test('should keep the legacy parseInt behavior for references that contain letters', () => {
      expect(getTransactionIdentifier(createRow({ reference: '12A' }))).toBe(12);
    });

    test('should be the default when the flag is passed as false', () => {
      expect(getTransactionIdentifier(createRow({ reference: '12A' }), false)).toBe(12);
    });
  });

  describe('with beinleumi-group:compositeTransactionIdentifier', () => {
    test('should keep the full reference instead of cutting it with parseInt', () => {
      expect(getTransactionIdentifier(createRow({ reference: '12A' }), true, accountNumber)).toBe(
        '127_1234_12A_01/03/2026_100.5_invented transfer description',
      );
    });

    test('should distinguish references that share a numeric prefix', () => {
      const first = getTransactionIdentifier(createRow({ reference: '12A' }), true, accountNumber);
      const second = getTransactionIdentifier(createRow({ reference: '12B' }), true, accountNumber);

      expect(first).not.toBe(second);
    });

    test('should return a defined identifier when the bank sends no reference', () => {
      const identifier = getTransactionIdentifier(createRow({ reference: '' }), true, accountNumber);

      expect(identifier).toBe('127_1234__01/03/2026_100.5_invented transfer description');
    });

    test('should distinguish two rows with the same reference and different dates', () => {
      const first = getTransactionIdentifier(createRow({ date: '01/03/2026' }), true, accountNumber);
      const second = getTransactionIdentifier(createRow({ date: '04/03/2026' }), true, accountNumber);

      expect(first).not.toBe(second);
    });

    test('should distinguish two rows with the same reference and date but different amounts', () => {
      const first = getTransactionIdentifier(createRow({ credit: '100.5' }), true, accountNumber);
      const second = getTransactionIdentifier(createRow({ debit: '250.75', credit: '' }), true, accountNumber);

      expect(first).not.toBe(second);
    });

    test('should distinguish the same row in two accounts', () => {
      const first = getTransactionIdentifier(createRow(), true, '127_1234');
      const second = getTransactionIdentifier(createRow(), true, '127_5678');

      expect(first).not.toBe(second);
    });

    test('should keep the identifier when a transaction moves from pending to completed', () => {
      const pending = getTransactionIdentifier(createRow({ status: TransactionStatuses.Pending }), true, accountNumber);
      const completed = getTransactionIdentifier(
        createRow({ status: TransactionStatuses.Completed }),
        true,
        accountNumber,
      );

      expect(pending).toBe(completed);
    });

    test('should still be defined when the account number is unknown', () => {
      expect(getTransactionIdentifier(createRow(), true)).toBe(
        '_90000001_01/03/2026_100.5_invented transfer description',
      );
    });

    test('should derive the same identifier twice for the same row', () => {
      expect(getTransactionIdentifier(createRow(), true, accountNumber)).toBe(
        getTransactionIdentifier(createRow(), true, accountNumber),
      );
    });
  });
});
