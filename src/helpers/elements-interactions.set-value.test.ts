import { setValue } from './elements-interactions';

describe('setValue', () => {
  test('passes the input value as a string argument to $eval', async () => {
    const input = { value: '' };
    const page = {
      $eval: jest.fn((_selector: string, callback: (element: unknown, value: string) => void, ...args: unknown[]) => {
        callback(input, ...(args as [string]));
        return Promise.resolve();
      }),
    };

    await setValue(page as any, '#input', 'hello');

    expect(page.$eval).toHaveBeenCalledWith('#input', expect.any(Function), 'hello');
    expect(input.value).toBe('hello');
  });
});
