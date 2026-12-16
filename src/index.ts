export { CompanyTypes, SCRAPERS } from './definitions';
export { default as createScraper } from './scrapers/factory';

// Note: the typo ScaperScrapingResult & ScraperLoginResult (sic) are exported here for backward compatibility
export {
  ScraperLoginResult as ScaperLoginResult,
  ScraperScrapingResult as ScaperScrapingResult,
  Scraper,
  ScraperCredentials,
  ScraperLoginResult,
  ScraperOptions,
  ScraperScrapingResult,
} from './scrapers/interface';

export { default as OneZeroScraper } from './scrapers/one-zero';

/**
 * The Chrome build the bundled Puppeteer version is made for. `index.test.ts` fails when a Puppeteer
 * update changes it; take the matching revision from
 * https://googlechromelabs.github.io/chrome-for-testing/known-good-versions.json
 */
export function getPuppeteerConfig() {
  return { chromeVersion: '158.0.8127.88', chromiumRevision: '1727472' };
}
