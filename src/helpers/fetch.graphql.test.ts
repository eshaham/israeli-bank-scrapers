import { fetchGraphql } from './fetch';

describe('fetchGraphql', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test('throws a descriptive error when the response is empty', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      json: jest.fn().mockResolvedValue(null),
    }) as any;

    await expect(fetchGraphql('https://api.example.test/graphql', 'query {}')).rejects.toThrow(
      'GraphQL request to https://api.example.test/graphql returned no response',
    );
  });

  test('throws the first GraphQL error message', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      json: jest.fn().mockResolvedValue({ errors: [{ message: 'Unauthorized' }] }),
    }) as any;

    await expect(fetchGraphql('https://api.example.test/graphql', 'query {}')).rejects.toThrow('Unauthorized');
  });

  test('returns the data payload', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      json: jest.fn().mockResolvedValue({ data: { customer: [] } }),
    }) as any;

    await expect(fetchGraphql('https://api.example.test/graphql', 'query {}')).resolves.toEqual({ customer: [] });
  });
});
