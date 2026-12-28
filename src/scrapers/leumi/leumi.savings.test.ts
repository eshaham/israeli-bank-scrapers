import { getSavingsAccounts } from './leumi';

describe('Leumi getSavingsAccounts', () => {
  test('skips null deposit entries and keeps valid savings accounts', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue([
        JSON.stringify({
          depositsAndSavingsItems: [null, { depositId: '1', currentBalance: 100, productName: 'Deposit' }],
        }),
        200,
      ]),
    };

    await expect(getSavingsAccounts(page as any, '123')).resolves.toEqual([
      {
        accountNumber: '123-1',
        savingsAccount: true,
        balance: 100,
        txns: [],
      },
    ]);
  });
});
