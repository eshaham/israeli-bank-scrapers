import { ISO_DATE_REGEX } from '../constants';
import { convertTransactions } from './mizrahi';

function row(overrides: Record<string, unknown> = {}) {
  return {
    RecTypeSpecified: true,
    MC02PeulaTaaEZ: '2026-03-01T00:00:00',
    MC02SchumEZ: -100.5,
    MC02AsmahtaMekoritEZ: '90000001',
    MC02TnuaTeurEZ: 'invented transfer',
    IsTodayTransaction: false,
    MC02ErehTaaEZ: '2026-03-01T00:00:00',
    MC02KodGoremEZ: 12,
    MC02SugTnuaKaspitEZ: 34,
    MC02AgidEZ: 56,
    MC02SeifMaralEZ: 78,
    MC02NoseMaralEZ: 90,
    TransactionNumber: null,
    ...overrides,
  } as any;
}

const noDetails = () => Promise.resolve({ entries: {}, memo: 'memo' });

describe('Mizrahi convertTransactions', () => {
  test('maps valid rows to ISO-dated transactions', async () => {
    const [txn] = await convertTransactions([row()], noDetails);

    expect(txn.date).toMatch(ISO_DATE_REGEX);
    expect(txn.processedDate).toBe(txn.date);
    expect(txn.memo).toBe('memo');
    expect(txn.originalAmount).toBe(-100.5);
  });

  test('drops null rows and rows with missing or invalid dates', async () => {
    const result = await convertTransactions(
      [null as any, row({ MC02PeulaTaaEZ: '' }), row({ MC02PeulaTaaEZ: 'not-a-date' }), row()],
      noDetails,
    );

    expect(result).toHaveLength(1);
  });

  test('returns an empty array for null/undefined transaction lists', async () => {
    await expect(convertTransactions(null, noDetails)).resolves.toEqual([]);
    await expect(convertTransactions(undefined, noDetails)).resolves.toEqual([]);
  });
});
