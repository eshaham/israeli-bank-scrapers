import { getOpenPickerAccountsCount, scrapeAccounts, selectAccountFromPicker } from './mizrahi';

const ACCOUNT_ITEM_SELECTOR = '#AccountPicker .item';

function makeAccount(accountNumber: string) {
  return { accountNumber, txns: [] };
}

describe('Mizrahi scrapeAccounts', () => {
  test('keeps succeeded accounts when one account throws', async () => {
    const selectAccount = jest.fn().mockResolvedValue(undefined);
    const fetchAccount = jest.fn((index: number) =>
      index === 1 ? Promise.reject(new Error('boom')) : Promise.resolve([makeAccount(`acc-${index}`)]),
    );

    const { accounts, errors } = await scrapeAccounts(3, selectAccount, fetchAccount);

    expect(accounts).toEqual([makeAccount('acc-0'), makeAccount('acc-2')]);
    expect(errors).toEqual(['account #2: boom']);
    expect(selectAccount).toHaveBeenCalledTimes(3);
    expect(selectAccount.mock.calls).toEqual([[0], [1], [2]]);
  });

  test('reports every failed account when none succeed', async () => {
    const selectAccount = jest.fn().mockResolvedValue(undefined);
    const fetchAccount = jest
      .fn()
      .mockRejectedValueOnce(new Error('first failure'))
      .mockRejectedValueOnce(new Error('second failure'));

    const { accounts, errors } = await scrapeAccounts(2, selectAccount, fetchAccount);

    expect(accounts).toEqual([]);
    expect(errors).toEqual(['account #1: first failure', 'account #2: second failure']);
  });

  test('unwraps nested AggregateError values into readable messages', async () => {
    const inner = new AggregateError([new Error('deep one'), new Error('deep two')], 'inner');
    const outer = new AggregateError([inner, new Error('shallow')], 'outer');
    const selectAccount = jest.fn().mockResolvedValue(undefined);
    const fetchAccount = jest.fn().mockRejectedValue(outer);

    const { errors } = await scrapeAccounts(1, selectAccount, fetchAccount);

    expect(errors).toEqual(['account #1: deep one; deep two; shallow']);
  });

  test('falls back to the error string for an empty AggregateError', async () => {
    const aggregate = new AggregateError([], 'nothing succeeded');
    const selectAccount = jest.fn().mockResolvedValue(undefined);
    const fetchAccount = jest.fn().mockRejectedValue(aggregate);

    const { errors } = await scrapeAccounts(1, selectAccount, fetchAccount);

    expect(errors).toEqual([`account #1: ${String(aggregate)}`]);
  });
});

describe('Mizrahi selectAccountFromPicker', () => {
  test('waits for picker items to render before counting accounts', async () => {
    const page = {
      waitForSelector: jest.fn().mockResolvedValue({}),
      $$: jest.fn().mockResolvedValue([{}, {}, {}]),
    };

    await expect(getOpenPickerAccountsCount(page as any)).resolves.toBe(3);
    expect(page.waitForSelector).toHaveBeenCalledWith(ACCOUNT_ITEM_SELECTOR, { timeout: 30000 });
  });

  test('opens the picker only when it is closed', async () => {
    const page = {
      $$: jest.fn().mockResolvedValue([{}, {}]),
      waitForSelector: jest.fn().mockResolvedValue(undefined),
      $eval: jest.fn().mockResolvedValue(undefined),
    };

    await selectAccountFromPicker(page as any, 1);

    expect(page.waitForSelector).not.toHaveBeenCalled();
    expect(page.$eval).toHaveBeenCalledTimes(1);
    expect(page.$eval).toHaveBeenCalledWith(`${ACCOUNT_ITEM_SELECTOR}:nth-child(2)`, expect.any(Function));
  });

  test('opens the picker when no items are rendered, then selects the requested account', async () => {
    const page = {
      $$: jest.fn().mockResolvedValue([]),
      waitForSelector: jest.fn().mockResolvedValue(undefined),
      $eval: jest.fn().mockResolvedValue(undefined),
    };

    await selectAccountFromPicker(page as any, 0);

    expect(page.waitForSelector).toHaveBeenNthCalledWith(1, '#dropdownBasic, .item', { timeout: 30000 });
    expect(page.$eval).toHaveBeenNthCalledWith(1, '#dropdownBasic, .item', expect.any(Function));
    expect(page.waitForSelector).toHaveBeenNthCalledWith(2, ACCOUNT_ITEM_SELECTOR, { timeout: 30000 });
    expect(page.$eval).toHaveBeenNthCalledWith(2, `${ACCOUNT_ITEM_SELECTOR}:nth-child(1)`, expect.any(Function));
  });
});
