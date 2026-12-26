type Falsy = false | '' | 0 | null | undefined;

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}

export const SECOND = 1000;

type WaitUntilReturn<T> = T extends Falsy ? never : Promise<NonNullable<T>>;

type Timer = ReturnType<typeof setTimeout>;

/**
 * Wait until a promise resolves with a truthy value or reject after a timeout
 */
export function waitUntil<T>(
  asyncTest: () => Promise<T>,
  description = '',
  timeout = 10000,
  interval = 100,
): WaitUntilReturn<T> {
  return new Promise<NonNullable<T>>((resolve, reject) => {
    let settled = false;
    let pollTimer: Timer | undefined;

    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (pollTimer !== undefined) {
        clearTimeout(pollTimer);
        pollTimer = undefined;
      }
      reject(new TimeoutError(description));
    }, timeout);

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      if (pollTimer !== undefined) {
        clearTimeout(pollTimer);
        pollTimer = undefined;
      }
      callback();
    };

    const poll = async (): Promise<void> => {
      if (settled) return;

      try {
        const value = await asyncTest();
        if (settled) return;

        if (value) {
          finish(() => resolve(value));
          return;
        }

        pollTimer = setTimeout(() => {
          void poll();
        }, interval);
      } catch (error) {
        finish(() => reject(error));
      }
    };

    void poll();
  }) as WaitUntilReturn<T>;
}

export async function raceTimeout<T>(ms: number, promise: Promise<T>): Promise<T | undefined> {
  let timer: Timer | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError('timeout')), ms);
      }),
    ]);
  } catch (error) {
    if (error instanceof TimeoutError) {
      return undefined;
    }
    throw error;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function runSerial<T>(actions: (() => Promise<T>)[]): Promise<T[]> {
  const results: T[] = [];
  for (const action of actions) {
    results.push(await action());
  }
  return results;
}

export function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function randomDelay(min: number = 500, max: number = 2000): Promise<void> {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, delay));
}
