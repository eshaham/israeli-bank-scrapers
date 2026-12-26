import { getDebug } from './debug';
import { sleep } from './waiting';

const debug = getDebug('scrape-accounts');

export type ScrapeAccountsOptions<TItem> = {
  debugName?: string;
  label?: (item: TItem, index: number) => string;
  parallel?: boolean;
  delayBetweenItemsMs?: number;
};

export type ScrapeAccountsResult<TAccount> = {
  accounts: TAccount[];
  errors: string[];
};

export function describeError(error: unknown): string {
  if (error instanceof AggregateError) {
    if (error.errors.length === 0) {
      return String(error);
    }
    return error.errors.map(describeError).join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}

function appendResult<TAccount>(accounts: TAccount[], result: TAccount | TAccount[] | null | undefined): void {
  if (Array.isArray(result)) {
    accounts.push(...result);
  } else if (result !== null && result !== undefined) {
    accounts.push(result);
  }
}

/**
 * Iterate over scraper items (accounts, cards or portfolios), collect successful results and
 * isolate item failures so one bad item does not discard the rest of the scrape.
 */
export async function scrapeAccounts<TItem, TAccount>(
  items: readonly TItem[],
  scrapeItem: (item: TItem, index: number) => Promise<TAccount | TAccount[] | null | undefined>,
  options: ScrapeAccountsOptions<TItem> = {},
): Promise<ScrapeAccountsResult<TAccount>> {
  const { debugName = 'scrape-accounts', label, parallel = false, delayBetweenItemsMs = 0 } = options;
  const itemLabel = (item: TItem, index: number) => (label ? label(item, index) : `#${index + 1}`);
  const accounts: TAccount[] = [];
  const errors: string[] = [];
  const log = debugName === 'scrape-accounts' ? debug : getDebug(debugName);

  if (parallel) {
    const settled = await Promise.allSettled(items.map((item, index) => scrapeItem(item, index)));
    settled.forEach((entry, index) => {
      if (entry.status === 'fulfilled') {
        appendResult(accounts, entry.value);
      } else {
        const message = describeError(entry.reason);
        errors.push(`${itemLabel(items[index], index)}: ${message}`);
        log('failed to fetch item %s, continuing: %s', itemLabel(items[index], index), message);
      }
    });
    return { accounts, errors };
  }

  for (let index = 0; index < items.length; index += 1) {
    if (index > 0 && delayBetweenItemsMs > 0) {
      await sleep(delayBetweenItemsMs);
    }
    const item = items[index];
    try {
      appendResult(accounts, await scrapeItem(item, index));
    } catch (error) {
      const message = describeError(error);
      errors.push(`${itemLabel(item, index)}: ${message}`);
      log('failed to fetch item %s, continuing: %s', itemLabel(item, index), message);
    }
  }

  return { accounts, errors };
}
