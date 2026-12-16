import * as puppeteer from 'puppeteer';
import { getPuppeteerConfig } from './index';

describe('getPuppeteerConfig', () => {
  test('matches the Chrome version of the installed Puppeteer', () => {
    // Exported by Puppeteer at runtime, but missing from its type definitions
    const { PUPPETEER_REVISIONS } = puppeteer as unknown as { PUPPETEER_REVISIONS: { chrome: string } };

    expect(getPuppeteerConfig()).toEqual({
      chromeVersion: PUPPETEER_REVISIONS.chrome,
      chromiumRevision: '1727472',
    });
  });
});
