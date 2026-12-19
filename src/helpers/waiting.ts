type Falsy = false | '' | 0 | null | undefined;

export class TimeoutError extends Error {}

export const SECOND = 1000;

type WaitUntilReturn<T> = T extends Falsy ? never : Promise<NonNullable<T>>;

function timeoutPromise<T>(ms: number, promise: Promise<T>, description: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => {
      timeoutId = undefined;
      const error = new TimeoutError(description);
      reject(error);
    }, ms);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  });
}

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
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(pollTimer);
      clearTimeout(timeoutTimer);
      callback();
    };

    const timeoutTimer = setTimeout(() => {
      finish(() => reject(new TimeoutError(description)));
    }, timeout);

    const wait = () => {
      let testResult: Promise<T>;
      try {
        testResult = asyncTest();
      } catch (error) {
        finish(() => reject(error instanceof Error ? error : new Error(String(error))));
        return;
      }

      testResult
        .then(value => {
          if (settled) return;
          if (value) {
            finish(() => resolve(value));
          } else {
            pollTimer = setTimeout(wait, interval);
          }
        })
        .catch(error => {
          finish(() => reject(error instanceof Error ? error : new Error(String(error))));
        });
    };

    wait();
  }) as WaitUntilReturn<T>;
}

export function raceTimeout(ms: number, promise: Promise<any>) {
  return timeoutPromise(ms, promise, 'timeout').catch(err => {
    if (!(err instanceof TimeoutError)) throw err;
  });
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
