import { waitForPostLogin } from './base-beinleumi-group';

describe('Beinleumi waitForPostLogin', () => {
  test('recognizes the PortalNG shell after login', async () => {
    const waitForSelector = jest.fn((selector: string) =>
      selector === '#portal-exit-portal' ? Promise.resolve({}) : new Promise(() => undefined),
    );

    await waitForPostLogin({ waitForSelector } as any);

    expect(waitForSelector).toHaveBeenCalledWith('#portal-exit-portal', { visible: true, timeout: undefined });
  });
});
