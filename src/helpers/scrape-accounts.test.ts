import { describeError, scrapeAccounts } from './scrape-accounts';

describe('scrapeAccounts', () => {
  test('returns healthy accounts when one item fails', async () => {
    const scrapeItem = jest.fn((item: string) =>
      item === 'bad' ? Promise.reject(new Error('boom')) : Promise.resolve({ accountNumber: item }),
    );

    const result = await scrapeAccounts(['one', 'bad', 'two'], scrapeItem, { label: item => item });

    expect(result.accounts).toEqual([{ accountNumber: 'one' }, { accountNumber: 'two' }]);
    expect(result.errors).toEqual(['bad: boom']);
    expect(scrapeItem).toHaveBeenCalledTimes(3);
  });

  test('flattens array results and ignores empty results', async () => {
    const result = await scrapeAccounts([1, 2, 3], item =>
      Promise.resolve(item === 2 ? [item, item * 10] : item === 3 ? null : item),
    );

    expect(result.accounts).toEqual([1, 2, 20]);
    expect(result.errors).toEqual([]);
  });

  test('returns no accounts and all errors when every item fails', async () => {
    const result = await scrapeAccounts(['one', 'two'], () => Promise.reject(new Error('boom')));

    expect(result.accounts).toEqual([]);
    expect(result.errors).toEqual(['#1: boom', '#2: boom']);
  });

  test('supports parallel execution and preserves item order', async () => {
    const result = await scrapeAccounts(
      ['slow', 'fast', 'bad'],
      async item => {
        if (item === 'bad') {
          throw new Error('failed');
        }
        await new Promise(resolve => setTimeout(resolve, item === 'slow' ? 10 : 0));
        return item;
      },
      { parallel: true },
    );

    expect(result.accounts).toEqual(['slow', 'fast']);
    expect(result.errors).toEqual(['#3: failed']);
  });

  test('waits between sequential items when a delay is configured', async () => {
    jest.useFakeTimers();
    try {
      const calls: number[] = [];
      const promise = scrapeAccounts(
        [1, 2, 3],
        item => {
          calls.push(item);
          return Promise.resolve(item);
        },
        { delayBetweenItemsMs: 100 },
      );

      expect(calls).toEqual([1]);
      await jest.advanceTimersByTimeAsync(100);
      expect(calls).toEqual([1, 2]);
      await jest.advanceTimersByTimeAsync(100);
      await expect(promise).resolves.toEqual({ accounts: [1, 2, 3], errors: [] });
      expect(calls).toEqual([1, 2, 3]);
    } finally {
      jest.useRealTimers();
    }
  });

  test('describeError flattens AggregateError messages', () => {
    const aggregate = new AggregateError([new Error('first'), 'second'], 'aggregate');
    expect(describeError(aggregate)).toBe('first; second');
    expect(describeError(new AggregateError([], 'empty aggregate'))).toBe('AggregateError: empty aggregate');
    expect(describeError('plain')).toBe('plain');
  });
});
