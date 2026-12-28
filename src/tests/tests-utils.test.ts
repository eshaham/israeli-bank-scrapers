import { getDefaultTestsConfig, getTestsConfig, maybeTestCompanyAPI } from './tests-utils';

describe('test configuration', () => {
  test('the fallback configuration is safe', () => {
    const config = getDefaultTestsConfig();

    expect(config.companyAPI.enabled).toBe(false);
    expect(config.credentials).toEqual({});
    expect(config.options.showBrowser).toBe(false);
    expect(config.options.startDate).toBeInstanceOf(Date);
  });

  test('the loader returns a usable configuration', () => {
    expect(getTestsConfig()).toBeDefined();
  });

  test('live company API tests follow the configured credentials and flag', () => {
    const config = getTestsConfig();
    const liveTestsAreEnabled = Boolean(config.companyAPI?.enabled && config.credentials?.hapoalim);

    expect(maybeTestCompanyAPI('hapoalim')).toBe(liveTestsAreEnabled ? test : test.skip);
  });
});
