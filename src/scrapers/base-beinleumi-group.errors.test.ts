import { getAccountTransactions } from './base-beinleumi-group';

function pageWithErrorText(errorText: string) {
  return {
    waitForSelector: jest.fn().mockResolvedValue({}),
    $: jest.fn().mockResolvedValue({}),
    $eval: jest.fn().mockResolvedValue(errorText),
  };
}

describe('Beinleumi account transaction error handling', () => {
  test('returns an empty list for the no-transactions-in-range message', async () => {
    const page = pageWithErrorText('לא נמצאו נתונים בנושא המבוקש');

    await expect(getAccountTransactions(page as any)).resolves.toEqual([]);
  });

  test('surfaces other page errors instead of returning an empty list', async () => {
    const page = pageWithErrorText('  פג תוקף החיבור, יש להתחבר מחדש  ');

    await expect(getAccountTransactions(page as any)).rejects.toThrow(
      'Error while fetching transactions: פג תוקף החיבור, יש להתחבר מחדש',
    );
  });
});
