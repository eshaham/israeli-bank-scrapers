import { createRequire } from 'module';

type PuppeteerRevisions = {
  chrome?: string;
};

type RevisionsModule = {
  PUPPETEER_REVISIONS?: PuppeteerRevisions;
};

export interface BrowserConfig {
  browser: 'chrome';
  version: string;
}

const localRequire = createRequire(__filename);

function getPackageName(): string {
  try {
    return String((localRequire('../../package.json') as { name?: string }).name ?? '');
  } catch {
    return '';
  }
}

function loadPuppeteerRevisions(): RevisionsModule {
  const puppeteerPackagePath = localRequire.resolve('puppeteer/package.json');
  const puppeteerRequire = createRequire(puppeteerPackagePath);
  return puppeteerRequire('puppeteer-core/internal/revisions.js') as RevisionsModule;
}

function loadDirectPuppeteerCoreRevisions(): RevisionsModule {
  return localRequire('puppeteer-core/internal/revisions.js') as RevisionsModule;
}

function loadDirectPuppeteerRevisions(): RevisionsModule {
  return localRequire('puppeteer/internal/revisions.js') as RevisionsModule;
}

const IS_CORE_PACKAGE = getPackageName() === 'israeli-bank-scrapers-core';

const REVISIONS_LOADERS: Array<() => RevisionsModule> = IS_CORE_PACKAGE
  ? [loadDirectPuppeteerCoreRevisions, loadPuppeteerRevisions]
  : [loadPuppeteerRevisions, loadDirectPuppeteerCoreRevisions, loadDirectPuppeteerRevisions];

function loadRevisions(): RevisionsModule {
  for (const loadRevisionsModule of REVISIONS_LOADERS) {
    try {
      return loadRevisionsModule();
    } catch {
      // Try the next package variation (puppeteer vs puppeteer-core)
    }
  }

  throw new Error('Unable to locate the installed Puppeteer revisions module');
}

/**
 * Returns the browser build that matches the Puppeteer version installed by this package.
 *
 * Use this value to download or locate Chrome when using the `israeli-bank-scrapers-core`
 * variation, which does not manage a browser installation.
 */
export function getBrowserConfig(): BrowserConfig {
  const version = loadRevisions().PUPPETEER_REVISIONS?.chrome;

  if (!version) {
    throw new Error('The installed Puppeteer package does not expose a Chrome revision');
  }

  return { browser: 'chrome', version };
}
