# Israeli Bank Scrapers - Get closer to your own data!

<img src="./logo.png" width="100" height="100" alt="Logo" align="left" />

[![NPM](https://nodei.co/npm/israeli-bank-scrapers.png)](https://nodei.co/npm/israeli-bank-scrapers/)

[![npm version](https://badge.fury.io/js/israeli-bank-scrapers.svg)](https://badge.fury.io/js/israeli-bank-scrapers)
[![Discord](https://img.shields.io/discord/924617301209260103?logo=discord)](https://discord.gg/2UvGM7aX4p)

> Important!
>
> Dates are parsed and formatted in the `Asia/Jerusalem` timezone so results do not depend on the
> host machine timezone. The library does **not** call `moment.tz.setDefault()` and does not change
> the timezone of your process. The transaction date fields remain ISO strings; see
> [#1222](https://github.com/eshaham/israeli-bank-scrapers/issues/1222) for the ongoing discussion
> about their exact meaning.

# What's here?

Scrapers for all major Israeli banks and credit card companies. Currently supported:

| Company | `CompanyTypes` value | Credentials | Notes |
| --- | --- | --- | --- |
| Bank Hapoalim | `hapoalim` | `userCode`, `password` | Up to one year |
| Bank Leumi | `leumi` | `username`, `password` | Up to one year |
| Discount Bank | `discount` | `id`, `password`, `num` | Up to one year |
| Mercantile Bank | `mercantile` | `id`, `password`, `num` | Up to one year |
| Mizrahi Bank | `mizrahi` | `username`, `password` | Up to one year |
| Otsar Hahayal Bank | `otsarHahayal` | `username`, `password` | Up to one year |
| Visa Cal | `visaCal` | `username`, `password` or `id`, `last4Digits`, `otpCodeRetriever` | Up to one year |
| Max (formerly Leumi Card) | `max` | `username`, `password` | Up to one year |
| Isracard | `isracard` | `id`, `password`, `card6Digits` | Up to one year |
| Amex | `amex` | `id`, `password`, `card6Digits` | Up to one year |
| Union Bank | `union` | `username`, `password` | Up to one year |
| Beinleumi | `beinleumi` | `username`, `password` | Up to one year |
| Massad | `massad` | `username`, `password` | Up to one year |
| Bank Yahav | `yahav` | `username`, `nationalID`, `password` | Up to six months |
| Beyhad Bishvilha | `beyahadBishvilha` | `id`, `password` | |
| OneZero | `oneZero` | `email`, `password`, plus OTP | See [Two-Factor Authentication](#two-factor-authentication-scrapers) |
| Behatsdaa | `behatsdaa` | `id`, `password` | |
| Pagi | `pagi` | `username`, `password` | |

The exact credential type for every company is available through the exported `CompanyCredentials`
map, and `createScraper()` returns a scraper with the matching credentials type.

# Prerequisites

[Node.js](https://nodejs.org) >= 22.22.2.

# Getting started

Install the package from npm:

```sh
npm install israeli-bank-scrapers --save
```

Then import and use it:

```ts
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

(async function () {
  try {
    const options = {
      companyId: CompanyTypes.leumi,
      startDate: new Date('2020-05-01'),
      combineInstallments: false,
      showBrowser: true,
    };

    const credentials = {
      username: 'vr29485',
      password: 'sometingsomething',
    };

    const scraper = createScraper(options);
    const scrapeResult = await scraper.scrape(credentials);

    if (scrapeResult.success) {
      scrapeResult.accounts?.forEach(account => {
        console.log(`found ${account.txns.length} transactions for account number ${account.accountNumber}`);
      });
    } else {
      throw new Error(`${scrapeResult.errorType}: ${scrapeResult.errorMessage}`);
    }
  } catch (e) {
    console.error(`scraping failed for the following reason: ${(e as Error).message}`);
  }
})();
```

Available options are declared in
[`src/scrapers/interface.ts`](./src/scrapers/interface.ts). Use the company-specific `loginFields` in
the `SCRAPERS` metadata to see which credential keys a scraper expects.

## Result structure

```ts
{
  success: boolean,
  accounts?: [{
    accountNumber: string,
    balance?: number,
    balanceDate?: string, // ISO date string
    cardFrame?: number,
    cardType?: 'bankIssued' | 'companyIssued',
    currency?: string,
    savingsAccount?: boolean,
    txns: [{
      type: 'normal' | 'installments',
      identifier?: string | number,
      date: string, // ISO timestamp of midnight in Asia/Jerusalem, serialized in UTC
      processedDate: string, // ISO timestamp of midnight in Asia/Jerusalem, serialized in UTC
      originalAmount: number,
      originalCurrency: string,
      chargedAmount: number,
      chargedCurrency?: string,
      description: string,
      memo?: string,
      status: 'completed' | 'pending',
      installments?: {
        number: number,
        total: number
      },
      category?: string,
      rawTransaction?: unknown
    }]
  }],
  futureDebits?: [{
    amount: number,
    amountCurrency: string,
    chargeDate?: string,
    bankAccountNumber?: string
  }],
  errorType?: ScraperErrorTypes, // only when success is false
  errorMessage?: string // only when success is false
}
```

`date` and `processedDate` are ISO timestamps of midnight in `Asia/Jerusalem`, serialized in UTC.
For example, a transaction dated 2026-11-10 is returned as `2026-11-09T22:00:00.000Z` (or
`T21:00:00.000Z` during daylight saving time). Slicing the first 10 characters of the UTC string
therefore yields the previous calendar day. To get the calendar date, format the instant in
`Asia/Jerusalem`:

```node
new Date(txn.date).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); // '2026-11-10'
```

On Node.js 26+, `Temporal.Instant.from(txn.date).toZonedDateTimeISO('Asia/Jerusalem').toPlainDate().toString()`
returns the calendar date directly. The package still supports Node.js 22.22.2, so the `Intl`-based
example above is the portable option.

`ScraperErrorTypes` can be one of:

- `TWO_FACTOR_RETRIEVER_MISSING`
- `INVALID_PASSWORD`
- `CHANGE_PASSWORD`
- `TIMEOUT`
- `ACCOUNT_BLOCKED`
- `GENERIC`
- `GENERAL_ERROR`

## Scraper metadata

```ts
import { SCRAPERS } from 'israeli-bank-scrapers';
```

`SCRAPERS` is keyed by `CompanyTypes` and contains:

```ts
{
  <companyId>: {
    name: string, // the name of the scraper
    loginFields: string[] // the credentials fields required by this scraper
  }
}
```

## Advanced options

### External browser

You can provide an existing Puppeteer browser. For backwards compatibility the library closes it
after scraping unless `skipCloseBrowser: true` is set.

```ts
import puppeteer from 'puppeteer';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const browser = await puppeteer.launch();
const scraper = createScraper({
  companyId: CompanyTypes.leumi,
  startDate: new Date('2020-05-01'),
  browser,
  skipCloseBrowser: true,
});

const scrapeResult = await scraper.scrape({ username: 'vr29485', password: 'sometingsomething' });
await browser.close();
```

### External browser context

Use a browser context to isolate cookies between parallel runs:

```ts
import puppeteer from 'puppeteer';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const browser = await puppeteer.launch();
const browserContext = await browser.createBrowserContext();
const scraper = createScraper({
  companyId: CompanyTypes.leumi,
  startDate: new Date('2020-05-01'),
  browserContext,
});

const scrapeResult = await scraper.scrape({ username: 'vr29485', password: 'sometingsomething' });
await browser.close();
```

### Opt-in features

Some scrapers expose opt-in features for breaking changes. Pass them through `optInFeatures`:

```ts
const scraper = createScraper({
  companyId: CompanyTypes.mizrahi,
  startDate: new Date('2024-01-01'),
  optInFeatures: ['mizrahi:compositeTransactionIdentifier'],
});
```

See the `OptInFeatures` type in [`src/scrapers/interface.ts`](./src/scrapers/interface.ts) for the
current list.

# Two-Factor Authentication Scrapers

Some companies require two-factor authentication. Provide either a real-time OTP callback or a
long-term token, depending on the scraper.

## Option 1: OTP callback

```ts
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const scraper = createScraper({
  companyId: CompanyTypes.oneZero,
  startDate: new Date('2024-01-01'),
});

const result = await scraper.scrape({
  email: 'user@example.com',
  password: 'password',
  phoneNumber: '+972501234567',
  otpCodeRetriever: async () => {
    // Ask the user for the code that was just sent to their phone.
    return '123456';
  },
});
```

## Option 2: Long-term token (OneZero)

```ts
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const scraper = createScraper({
  companyId: CompanyTypes.oneZero,
  startDate: new Date('2024-01-01'),
});

const triggerResult = await scraper.triggerTwoFactorAuth('+972501234567');
if (!triggerResult.success) {
  throw new Error(triggerResult.errorMessage);
}

const tokenResult = await scraper.getLongTermTwoFactorToken('123456');
if (!tokenResult.success) {
  throw new Error(tokenResult.errorMessage);
}

const result = await scraper.scrape({
  email: 'user@example.com',
  password: 'password',
  otpLongTermToken: tokenResult.longTermTwoFactorAuthToken,
});
```

# Deployment

The package is published to npm automatically when changes are merged into `master`.

# `israeli-bank-scrapers-core` library

> TL;DR: this is the same library as the default one, but it uses `puppeteer-core` instead of
> `puppeteer`. Use it when your application bundles `node_modules`, for example in Electron.
>
> Most users should use the default library.

The library is published twice:

1. [israeli-bank-scrapers](https://www.npmjs.com/package/israeli-bank-scrapers) - the default
   variation, which installs and manages Chromium through `puppeteer`.
2. [israeli-bank-scrapers-core](https://www.npmjs.com/package/israeli-bank-scrapers-core) - uses
   `puppeteer-core` and leaves the browser installation to you. This keeps bundles small and lets
   an application download the browser on demand.

```sh
npm install israeli-bank-scrapers-core --save
```

## Getting the Chromium version used by puppeteer-core

Use `getBrowserConfig()` to get the Chrome build expected by the installed Puppeteer version:

```ts
import { getBrowserConfig } from 'israeli-bank-scrapers-core';

const { browser, version } = getBrowserConfig();
// browser === 'chrome'
```

Download that version with [`@puppeteer/browsers`](https://www.npmjs.com/package/@puppeteer/browsers):

```sh
npx @puppeteer/browsers install chrome@<version>
```

Then pass the resulting executable path to the scraper through `executablePath`:

```ts
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers-core';

const scraper = createScraper({
  companyId: CompanyTypes.leumi,
  startDate: new Date('2024-01-01'),
  executablePath: '/absolute/path/to/chrome',
});
```

`getPuppeteerConfig()` is deprecated and kept only for backward compatibility in the current major
version. Its `chromiumRevision` value is not updated with the installed Puppeteer version and will be
removed in the next major release.

# Known projects

- [Scipio](https://github.com/t0mer/scipio) - A self-hosted RESTful API wrapper for fetching Israeli bank and credit card transactions over HTTP.
- [Israeli YNAB updater](https://github.com/eshaham/israeli-ynab-updater) - A command line tool for exporting banks data to CSVs, formatted specifically for [YNAB](https://www.youneedabudget.com)
- [Caspion](https://github.com/brafdlog/caspion) - An app for automatically sending transactions from Israeli banks and credit cards to budget tracking apps
- [Finance Notifier](https://github.com/LiranBri/finance-notifier) - A simple script with the ability to send custom financial alerts to multiple contacts and platforms
- [Moneyman](https://github.com/daniel-hauser/moneyman) - Automatically save transactions from all major Israeli banks and credit card companies, using GitHub actions (or a self hosted docker image)
- [Firefly iii Importer](https://github.com/itairaz1/israeli-bank-firefly-importer) - A tool to import your banks data into [Firefly iii](https://www.firefly-iii.org/), a free and open source financial manager.
- [Actual Budget Importer](https://github.com/tomerh2001/israeli-banks-actual-budget-importer) - A tool to import your banks data into [Actual Budget](https://actualbudget.com/), a free and open source financial manager.
- [Clarify](https://github.com/tomyweiss/clarify-expences) - A full-stack personal finance app for tracking income and expenses.
- [Asher MCP](https://github.com/shlomiuziel/asher-mcp) - Scrape & access your financial data with LLM using the Model Context Protocol.

Built something interesting you want to share here? [Let me know](https://goo.gl/forms/5Fb9JAjvzMIpmzqo2).

# Contributing and security

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for local tests, live tests, and pull request guidance.
- Report security issues privately according to [SECURITY.md](./SECURITY.md).

# License

The MIT License
