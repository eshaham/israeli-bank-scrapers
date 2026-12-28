import { getCardBalanceDate } from './max';

describe('Max getCardBalanceDate', () => {
  test('returns the date of the shekel cycle summary entry', () => {
    const card = {
      Last4Digits: '1234',
      CreditLimit: 10000,
      OpenToBuy: 8000,
      CycleSummary: [
        { Date: '2026-02-01', CurrencySymbol: '$' },
        { Date: '2026-01-15', CurrencySymbol: '₪' },
      ],
    };

    expect(getCardBalanceDate(card)).toBe('2026-01-15');
  });

  test('tolerates missing CycleSummary and missing CurrencySymbol values', () => {
    expect(
      getCardBalanceDate({
        Last4Digits: '1234',
        CreditLimit: 10000,
        OpenToBuy: 8000,
        CycleSummary: undefined as any,
      }),
    ).toBeUndefined();
    expect(
      getCardBalanceDate({
        Last4Digits: '1234',
        CreditLimit: 10000,
        OpenToBuy: 8000,
        CycleSummary: [{ Date: '2026-01-15', CurrencySymbol: undefined as any }],
      }),
    ).toBeUndefined();
  });

  test('skips null CycleSummary entries and finds a later shekel entry', () => {
    const card = {
      Last4Digits: '1234',
      CreditLimit: 10000,
      OpenToBuy: 8000,
      CycleSummary: [null, { Date: '2026-01-15', CurrencySymbol: '₪' }],
    };

    expect(getCardBalanceDate(card as any)).toBe('2026-01-15');
  });
});
