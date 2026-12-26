import { getTransactionsColsTypeClasses } from './base-beinleumi-group';
import { getTransactionsTableHeaders } from './union-bank';

function pageMissingTable() {
  return {
    waitForFunction: jest.fn().mockResolvedValue(undefined),
    $$eval: jest.fn().mockRejectedValue(new Error('Error: failed to find elements matching selector')),
  };
}

describe('missing table header fallbacks', () => {
  test('Beinleumi returns empty column mapping instead of throwing on null default', async () => {
    await expect(getTransactionsColsTypeClasses(pageMissingTable() as any, 'table#missing')).resolves.toEqual({});
  });

  test('Union Bank returns empty header mapping instead of throwing on null default', async () => {
    await expect(getTransactionsTableHeaders(pageMissingTable() as any, 'table#missing')).resolves.toEqual({});
  });
});
