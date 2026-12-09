import puppeteer, { Browser } from 'puppeteer';

const packages = ['puppeteer-core'];
if (require('../../package.json').dependencies.puppeteer) {
  packages.push('puppeteer');
}

describe.each(packages)('%s CommonJS interoperability', name => {
  test('loads the real module through Jest', () => {
    const actual = require(name);
    const native = (
      global as typeof global & { loadNativePuppeteer: (moduleName: string) => typeof actual }
    ).loadNativePuppeteer(name);

    expect(actual).toBe(native);
    expect(typeof actual.default.launch).toBe('function');
    expect(typeof actual.Browser).toBe('function');
    expect(actual.Browser).toBe(native.Browser);
  });
});

test('TypeScript imports use the real installed Puppeteer variant', () => {
  const name = require('../../package.json').dependencies.puppeteer ? 'puppeteer' : 'puppeteer-core';
  const native = (global as typeof global & { loadNativePuppeteer: (moduleName: string) => any }).loadNativePuppeteer(
    name,
  );

  expect(puppeteer).toBe(native.default);
  expect(Browser).toBe(native.Browser);
});
