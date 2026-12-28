export { CompanyTypes, SCRAPERS } from './definitions';
export { getBrowserConfig } from './helpers/puppeteer';
export type { BrowserConfig } from './helpers/puppeteer';
export { default as createScraper } from './scrapers/factory';

// Note: the typo ScaperScrapingResult & ScaperLoginResult (sic) are exported here for backward compatibility
export type {
  ScraperLoginResult as ScaperLoginResult,
  ScraperScrapingResult as ScaperScrapingResult,
  CompanyCredentials,
  Scraper,
  ScraperCredentials,
  ScraperLoginResult,
  ScraperOptions,
  ScraperScrapingResult,
} from './scrapers/interface';

export { default as OneZeroScraper } from './scrapers/one-zero';

/**
 * @deprecated The returned revision is not updated with the installed Puppeteer version.
 * Use {@link getBrowserConfig} instead. This function is kept for backward compatibility
 * and will be removed in the next major version.
 */
export function getPuppeteerConfig() {
  return { chromiumRevision: '1250580' }; // https://github.com/puppeteer/puppeteer/releases/tag/puppeteer-core-v22.5.0
}
