import { getAccountNumber } from './union-bank';

describe('Union Bank account number parsing', () => {
  test('replaces the branch separator and trims surrounding whitespace', async () => {
    const page = {
      $eval: jest.fn().mockResolvedValue('\n  123/456  \n'),
    };

    await expect(getAccountNumber(page as any)).resolves.toBe('123_456');
    expect(page.$eval).toHaveBeenCalledWith('#ddlAccounts_m_ddl option[selected="selected"]', expect.any(Function));
  });

  test('keeps an account number without a separator unchanged', async () => {
    const page = {
      $eval: jest.fn().mockResolvedValue(' 123456 '),
    };

    await expect(getAccountNumber(page as any)).resolves.toBe('123456');
  });
});
