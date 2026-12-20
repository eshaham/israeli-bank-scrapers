import { pageEval, pageEvalAll } from './elements-interactions';

function createPageWithRejection(message: string) {
  return {
    waitForFunction: jest.fn().mockResolvedValue(undefined),
    $eval: jest.fn().mockRejectedValue(new Error(message)),
    $$eval: jest.fn().mockRejectedValue(new Error(message)),
  };
}

describe('pageEval missing selector handling', () => {
  test.each([
    'Error: failed to find element matching selector "#missing"',
    'failed to find element matching selector "#missing"',
  ])('returns the default result for %j', async message => {
    const page = createPageWithRejection(message);

    await expect(pageEval(page as any, '#missing', 'fallback', () => 'value')).resolves.toBe('fallback');
  });

  test('rethrows unrelated errors', async () => {
    const page = createPageWithRejection('Execution context was destroyed');

    await expect(pageEval(page as any, '#missing', 'fallback', () => 'value')).rejects.toThrow(
      'Execution context was destroyed',
    );
  });
});

describe('pageEvalAll missing selector handling', () => {
  test.each([
    'Error: failed to find elements matching selector ".missing"',
    'failed to find elements matching selector ".missing"',
  ])('returns the default result for %j', async message => {
    const page = createPageWithRejection(message);

    await expect(pageEvalAll(page as any, '.missing', ['fallback'], elements => elements)).resolves.toEqual([
      'fallback',
    ]);
  });
});
