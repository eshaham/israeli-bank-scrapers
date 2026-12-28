import { maskHeadlessUserAgent } from './browser';

describe('maskHeadlessUserAgent', () => {
  test('replaces HeadlessChrome with Chrome', async () => {
    const page = {
      evaluate: jest.fn().mockResolvedValue('Mozilla/5.0 HeadlessChrome/146.0.0.0'),
      setUserAgent: jest.fn().mockResolvedValue(undefined),
    };

    await maskHeadlessUserAgent(page as any);

    expect(page.setUserAgent).toHaveBeenCalledWith('Mozilla/5.0 Chrome/146.0.0.0');
  });
});
