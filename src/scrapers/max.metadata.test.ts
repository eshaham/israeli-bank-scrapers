import { loadCategories, loadHomePageData } from './max';

describe('Max optional metadata loading', () => {
  test('returns an empty card map when the home page request fails', async () => {
    const page = { evaluate: jest.fn().mockRejectedValue(new Error('network down')) };

    await expect(loadHomePageData(page as any)).resolves.toEqual(new Map());
  });

  test('does not throw when the categories request fails', async () => {
    const page = { evaluate: jest.fn().mockRejectedValue(new Error('network down')) };

    await expect(loadCategories(page as any)).resolves.toBeUndefined();
  });
});
