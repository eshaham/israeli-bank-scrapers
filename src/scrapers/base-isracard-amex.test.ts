import { parseCardListBalances } from './base-isracard-amex';

describe('parseCardListBalances', () => {
  beforeEach(() => {
    // Isracard shows billing dates without a year, so the result depends on today's date
    jest.useFakeTimers({ now: new Date(2026, 6, 20) });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test.each([
    ['a January charge seen in December', new Date(2026, 11, 15), '02.01', '2027-01-02T00:00:00'],
    ['a December charge seen in January', new Date(2027, 0, 3), '31.12', '2026-12-31T00:00:00'],
    ['a charge later this month', new Date(2026, 11, 1), '15/12', '2026-12-15T00:00:00'],
    ['a charge on February 29', new Date(2028, 1, 10), '29.02', '2028-02-29T00:00:00'],
  ])('picks the right year for %s', (_, today, shownDate, expected) => {
    jest.setSystemTime(today);

    const balances = parseCardListBalances(`
      מסטרקארד
      7392
      ₪100.00 לחיוב ב-${shownDate}
      מסגרת: ₪1,000
      נותר לניצול: ₪900.00
    `);

    expect(balances.get('7392')?.balanceDate).toBe(expected);
  });

  test('parses card balance, balance date, and credit frame from the card-list page', () => {
    const balances = parseCardListBalances(`
      עבור כרטיס שמסתיים ב7392
      ניצלת עד כה 9,564.99 מתוך מסגרת האשראי 15,500 נכון לתאריך 10/08/2026
    `);

    expect(balances.get('7392')).toEqual({
      balance: -9564.99,
      balanceDate: '2026-08-10T00:00:00',
      cardFrame: 15500,
    });
  });

  test('skips card sections without a complete balance', () => {
    const balances = parseCardListBalances('עבור כרטיס שמסתיים ב7392');

    expect(balances.size).toBe(0);
  });

  test('derives an Isracard card balance from its credit frame and remaining credit', () => {
    const balances = parseCardListBalances(`
      מסטרקארד
      7392
      ₪9,564.99 לחיוב ב-10.08
      מסגרת: ₪15,500
      נותר לניצול: ₪5,935.01
    `);

    expect(balances.get('7392')).toEqual({
      balance: -9564.99,
      balanceDate: '2026-08-10T00:00:00',
      cardFrame: 15500,
    });
  });

  test('parses an Isracard card without a displayed billing date', () => {
    const balances = parseCardListBalances(`
      מסטרקארד
      7392 מבוטל
      מסגרת: ₪15,500
      נותר לניצול: ₪15,500
    `);

    expect(balances.get('7392')).toEqual({
      balance: 0,
      cardFrame: 15500,
    });
  });

  test('uses a single displayed Isracard billing date for cards without one', () => {
    const balances = parseCardListBalances(`
      מסטרקארד
      7392
      ₪9,564.99 לחיוב ב-10.09
      מסגרת: ₪15,500
      נותר לניצול: ₪5,935.01
      1234
      מסגרת: ₪5,000
      נותר לניצול: ₪4,328.00
    `);

    expect(balances.get('1234')).toEqual({
      balance: -672,
      balanceDate: '2026-09-10T00:00:00',
      cardFrame: 5000,
    });
  });

  test('does not use a shared Isracard billing date for a zero-frame card', () => {
    const balances = parseCardListBalances(`
      מסטרקארד
      7392
      ₪9,564.99 לחיוב ב-10.09
      מסגרת: ₪15,500
      נותר לניצול: ₪5,935.01
      1234 מבוטל
      מסגרת: ₪0
      נותר לניצול: ₪0.00
    `);

    expect(balances.get('1234')).toEqual({
      balance: 0,
      cardFrame: 0,
    });
  });
});
