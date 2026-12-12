import { getBrowserConfig, getPuppeteerConfig } from './index';

type RevisionsModule = {
  PUPPETEER_REVISIONS: {
    chrome: string;
  };
};

function getInstalledChromeVersion() {
  const revisions = require('puppeteer-core/internal/revisions.js') as RevisionsModule;
  return revisions.PUPPETEER_REVISIONS.chrome;
}

describe('browser configuration', () => {
  test('getBrowserConfig matches the installed Puppeteer Chrome revision', () => {
    expect(getBrowserConfig()).toEqual({
      browser: 'chrome',
      version: getInstalledChromeVersion(),
    });
  });

  test('getPuppeteerConfig keeps its legacy value for backward compatibility', () => {
    expect(getPuppeteerConfig()).toEqual({ chromiumRevision: '1250580' });
  });
});
