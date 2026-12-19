import { convertParsedDataToTransactions } from './visa-cal';

describe('Visa Cal convertParsedDataToTransactions', () => {
  test('tolerates pending data without cardsList', () => {
    const result = convertParsedDataToTransactions([], { result: {} } as any);

    expect(result).toEqual([]);
  });

  test('tolerates completed months without bankAccounts/debit arrays', () => {
    const result = convertParsedDataToTransactions(
      [
        { result: {} } as any,
        { result: { bankAccounts: [{}] } } as any,
        { result: { bankAccounts: [{ debitDates: [], immidiateDebits: {} }] } } as any,
      ],
      null,
    );

    expect(result).toEqual([]);
  });

  test('tolerates debit-date entries without a transactions array', () => {
    const result = convertParsedDataToTransactions(
      [
        {
          result: {
            bankAccounts: [
              {
                debitDates: [{}],
                immidiateDebits: { debitDays: [{ transactions: undefined }] },
              },
            ],
          },
        } as any,
      ],
      null,
    );

    expect(result).toEqual([]);
  });
});
