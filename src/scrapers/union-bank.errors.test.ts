import { getAccountTransactions } from './union-bank';

function pageWithErrorText(errorText: string) {
  return {
    waitForSelector: jest.fn().mockResolvedValue({}),
    $: jest.fn().mockResolvedValue({}),
    $eval: jest.fn().mockResolvedValue(errorText),
  };
}

describe('Union Bank account transaction error handling', () => {
  test('returns an empty list for the no-transactions-in-range message', async () => {
    const page = pageWithErrorText('לא קיימות תנועות מתאימות על פי הסינון שהוגדר');

    await expect(getAccountTransactions(page as any)).resolves.toEqual([]);
  });

  test('surfaces other page errors instead of returning an empty list', async () => {
    const page = pageWithErrorText('  אירעה שגיאה בטעינת הנתונים  ');

    await expect(getAccountTransactions(page as any)).rejects.toThrow(
      'Error while fetching transactions: אירעה שגיאה בטעינת הנתונים',
    );
  });
});
