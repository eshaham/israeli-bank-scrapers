# <img src="./logo.png" width="120" height="120" alt="Logo" align="left" /> Israeli Bank Scrapers

**Get closer to your own data.** Scrape transactions, balances and account details from every major Israeli bank and credit card company — programmatically, from Node.js.

[![npm version](https://img.shields.io/npm/v/israeli-bank-scrapers?logo=npm&logoColor=white&color=cb3837)](https://www.npmjs.com/package/israeli-bank-scrapers)
[![npm downloads](https://img.shields.io/npm/dm/israeli-bank-scrapers?logo=npm&logoColor=white)](https://www.npmjs.com/package/israeli-bank-scrapers)
[![Node.js](https://img.shields.io/node/v/israeli-bank-scrapers?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![License](https://img.shields.io/github/license/eshaham/israeli-bank-scrapers)](./LICENSE)

[![Node CI](https://github.com/eshaham/israeli-bank-scrapers/actions/workflows/nodeCI.yml/badge.svg)](https://github.com/eshaham/israeli-bank-scrapers/actions/workflows/nodeCI.yml)
[![Lint](https://github.com/eshaham/israeli-bank-scrapers/actions/workflows/lint.yml/badge.svg)](https://github.com/eshaham/israeli-bank-scrapers/actions/workflows/lint.yml)
[![Discord](https://img.shields.io/discord/924617301209260103?logo=discord&logoColor=white)](https://discord.gg/2UvGM7aX4p)

[Getting Started](#installation) · [Supported Scrapers](#supported-scrapers) · [Options](#scraper-options) · [2FA](#two-factor-authentication) · [Projects](#known-projects) · [Contributing](./CONTRIBUTING.md)

> [!IMPORTANT]
> The scrapers are configured to use the `Asia/Jerusalem` timezone, avoiding conflicts when running outside Israel.

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Supported Scrapers](#supported-scrapers)
- [Result Structure](#result-structure)
- [Scraper Options](#scraper-options)
- [External Browser & Context](#external-browser--context)
- [Opt-in Features](#opt-in-features)
- [Two-Factor Authentication](#two-factor-authentication)
- [`israeli-bank-scrapers-core`](#israeli-bank-scrapers-core)
- [Per-Scraper Credentials](#per-scraper-credentials)
- [Known Projects](#known-projects)
- [Contributing](#contributing)
- [License](#license)

## Installation

Requires [Node.js](https://nodejs.org) `>= 22.22.2`.

```sh
npm install israeli-bank-scrapers --save
```

## Quick Start

```js
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

(async function () {
  try {
    const options = {
      companyId: CompanyTypes.leumi,
      startDate: new Date('2025-01-01'),
      combineInstallments: false,
      showBrowser: true,
    };

    const credentials = {
      username: 'your-username',
      password: 'your-password',
    };

    const scraper = createScraper(options);
    const scrapeResult = await scraper.scrape(credentials);

    if (scrapeResult.success) {
      for (const account of scrapeResult.accounts) {
        console.log(`Found ${account.txns.length} transactions for account ${account.accountNumber}`);
      }
    } else {
      throw new Error(scrapeResult.errorType);
    }
  } catch (e) {
    console.error(`Scraping failed: ${e.message}`);
  }
})();
```

You can also inspect scraper metadata at runtime:

```js
import { SCRAPERS } from 'israeli-bank-scrapers';
```

```js
{
  [companyId]: {
    name: 'The scraper display name',
    loginFields: ['username', 'password'], // fields required by this scraper's credentials
  }
}
```

## Supported Scrapers

| Company | `CompanyTypes` key | Credentials fields | Notes |
| --- | --- | --- | --- |
| Bank Hapoalim | `hapoalim` | `userCode`, `password` | Up to 1 year |
| Bank Leumi | `leumi` | `username`, `password` | Up to 1 year |
| Discount Bank | `discount` | `id`, `password`, `num` | Up to 1 year (minus 1 day) |
| Mercantile Bank | `mercantile` | `id`, `password`, `num` | Up to 1 year (minus 1 day) · no memo field |
| Mizrahi Bank | `mizrahi` | `username`, `password` | Up to 1 year |
| Bank Otsar Hahayal | `otsarHahayal` | `username`, `password` | Up to 1 year |
| Union Bank | `union` | `username`, `password` | — |
| Beinleumi | `beinleumi` | `username`, `password` | — |
| Massad | `massad` | `username`, `password` | — |
| Bank Yahav | `yahav` | `username`, `nationalID`, `password` | Up to 6 months |
| Visa Cal | `visaCal` | `username`, `password` | Up to 1 year |
| Max (formerly Leumi Card) | `max` | `username`, `password` | Up to 1 year |
| Isracard | `isracard` | `id`, `card6Digits`, `password` | Up to 1 year |
| Amex | `amex` | `id`, `card6Digits`, `password` | Up to 1 year |
| Beyhad Bishvilha — ביחד בשבילך | `beyahadBishvilha` | `id`, `password` | — |
| Behatsdaa — בהצדעה | `behatsdaa` | `id`, `password` | — |
| OneZero *(Experimental)* | `oneZero` | `email`, `password`, plus 2FA fields | See [2FA](#two-factor-authentication) |
| Pagi | `pagi` | `username`, `password` | — |

## Result Structure

```ts
{
  success: boolean;
  accounts: [{
    accountNumber: string;
    balance?: number; // Account balance. Not implemented for all accounts.
    txns: [{
      type: 'normal' | 'installments';
      identifier?: string;
      date: string;          // ISO date string
      processedDate: string; // ISO date string
      originalAmount: number;
      originalCurrency: string;
      chargedAmount: number;
      description: string;
      memo?: string | null;
      installments?: {
        number: number; // Current installment number
        total: number;  // Total number of installments
      };
      status: 'completed' | 'pending';
    }];
  }];
  futureDebits?: FutureDebit[];
  errorType?: 'INVALID_PASSWORD' | 'CHANGE_PASSWORD' | 'ACCOUNT_BLOCKED' | 'UNKNOWN_ERROR' | 'TIMEOUT' | 'GENERIC';
  errorMessage?: string;
}
```

`errorType` and `errorMessage` are only present when `success` is `false`.

## Scraper Options

The full typed declaration lives in [`src/scrapers/interface.ts`](./src/scrapers/interface.ts). The most commonly used options:

| Option | Type | Description |
| --- | --- | --- |
| `companyId` | `CompanyTypes` | **Required.** The company to scrape. |
| `startDate` | `Date` | **Required.** Fetch transactions from this date onward. |
| `combineInstallments` | `boolean` | Combine all installments into the first transaction. |
| `showBrowser` | `boolean` | Show the browser window (default `false`, great for debugging). |
| `verbose` | `boolean` | Include additional debug info in the output. |
| `futureMonthsToScrape` | `number` | Scrape transactions up to X months in the future. |
| `storeFailureScreenShotPath` | `string` | Save a screenshot on failure for debugging. |
| `defaultTimeout` | `number` | Puppeteer `page.setDefaultTimeout` value in ms. |
| `navigationRetryCount` | `number` | Retry navigation on failure (default `0`). |
| `additionalTransactionInformation` | `boolean` | Fetch extra info (e.g. categories); slower. |
| `includeRawTransaction` | `boolean` | Include the raw source transaction for debugging. |
| `viewportSize` | `{ width; height }` | Browser viewport size (default `1024x768`). |
| `preparePage` | `(page) => Promise<void>` | Customize the Puppeteer page before use. |
| `prepareBrowser` | `(browser) => Promise<void>` | Customize the browser instance before use. |
| `args` | `string[]` | Extra Chromium launch flags. |
| `executablePath` | `string` | Path to a local Chromium binary (for `israeli-bank-scrapers-core`). |
| `outputData` | `OutputDataOptions` | Control date filtering of the output. |
| `optInFeatures` | `OptInFeatures[]` | Enable opt-in features. |

See also [`src/definitions.ts`](./src/definitions.ts) for the credentials supported by each company.

## External Browser & Context

### External browser

Provide an externally created browser (e.g. `puppeteer.launch()`). For backwards compatibility the library closes the browser when done unless `skipCloseBrowser` is `true`.

```ts
import puppeteer from 'puppeteer';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const browser = await puppeteer.launch();
const scraper = createScraper({
  companyId: CompanyTypes.leumi,
  startDate: new Date('2025-01-01'),
  browser,
  skipCloseBrowser: true,
});

const result = await scraper.scrape({ username: 'your-username', password: 'your-password' });
await browser.close();
```

### External browser context

Share one browser across parallel scrapers without sharing cookies between them:

```ts
import puppeteer from 'puppeteer';
import { CompanyTypes, createScraper } from 'israeli-bank-scrapers';

const browser = await puppeteer.launch();
const browserContext = await browser.createBrowserContext();
const scraper = createScraper({
  companyId: CompanyTypes.leumi,
  startDate: new Date('2025-01-01'),
  browserContext,
});

const result = await scraper.scrape({ username: 'your-username', password: 'your-password' });
await browser.close();
```

## Opt-in Features

Some scrapers expose opt-in features for breaking changes that are not enabled by default. Pass them through `optInFeatures` when creating the scraper:

```ts
const scraper = createScraper({
  companyId: CompanyTypes.mizrahi,
  startDate: new Date('2025-01-01'),
  optInFeatures: ['mizrahi:pendingIfNoIdentifier'],
});
```

Available features are declared in the [`OptInFeatures`](./src/scrapers/interface.ts) type.

## Two-Factor Authentication

Some companies require 2FA, so they can't be fully automated. You can either provide an async callback that retrieves real-time secrets (like OTP codes), or — where supported — use a long-term token.

**Option 1 — OTP callback**

```js
const result = await scraper.scrape({
  email: 'your-email',
  password: 'your-password',
  phoneNumber: 'your-phone-number',
  otpCodeRetriever: async () => {
    // Prompt the user or read from your secret provider
    return await promptForOtpCode();
  },
});
```

**Option 2 — Long-term token (e.g. OneZero)**

```js
await scraper.triggerTwoFactorAuth(phoneNumber);

// OTP is sent; retrieve it from the user or your provider
const otpCode = '123456';
const tokenResult = scraper.getLongTermTwoFactorToken(otpCode);
/*
{
  success: true,
  longTermTwoFactorAuthToken: 'eyJraWQiOiJiNzU3OGM5Yy0wM2Yy...'
}
*/
```

## `israeli-bank-scrapers-core`

> **TL;DR:** Same library, but built on `puppeteer-core` instead of `puppeteer` — ideal for Electron and bundled apps.

The library is published twice:

1. [`israeli-bank-scrapers`](https://www.npmjs.com/package/israeli-bank-scrapers) — the default, using `puppeteer`, which downloads and manages Chromium automatically (increases `node_modules` size by several hundred MB).
2. [`israeli-bank-scrapers-core`](https://www.npmjs.com/package/israeli-bank-scrapers-core) — uses `puppeteer-core` with no bundled Chromium. You supply the Chromium binary path via `executablePath`.

```sh
npm install israeli-bank-scrapers-core --save
```

### Providing Chromium for `puppeteer-core`

1. Get the required revision:

```js
import { getPuppeteerConfig } from 'israeli-bank-scrapers-core';

const chromiumVersion = getPuppeteerConfig().chromiumRevision;
```

2. Download that Chromium revision manually or with a helper such as [`download-chromium`](https://www.npmjs.com/package/download-chromium) (which caches downloads and reports progress).

3. Pass the absolute path to the binary using the `executablePath` option.

## Per-Scraper Credentials

Every scraper expects a credentials object matching the fields below. See [`SCRAPERS`](./src/definitions.ts) for the canonical list.

<details>
<summary><strong>Bank Hapoalim</strong></summary>

```js
const credentials = { userCode: '<user identification code>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Bank Leumi</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Discount Bank</strong></summary>

```js
const credentials = { id: '<user identification number>', password: '<password>', num: '<user identification code>' };
```

Supports fetching transactions from up to one year (minus 1 day).
</details>

<details>
<summary><strong>Mercantile Bank</strong></summary>

```js
const credentials = { id: '<user identification number>', password: '<password>', num: '<user identification code>' };
```

Supports fetching transactions from up to one year (minus 1 day). Known limitation: missing memo field.
</details>

<details>
<summary><strong>Mizrahi Bank</strong></summary>

```js
const credentials = { username: '<user identification number>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Beinleumi &amp; Massad</strong></summary>

Identical scrapers:

```js
const credentials = { username: '<user name>', password: '<password>' };
```
</details>

<details>
<summary><strong>Bank Otsar Hahayal</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Union Bank</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```
</details>

<details>
<summary><strong>Visa Cal</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Max (formerly Leumi Card)</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Isracard</strong></summary>

```js
const credentials = { id: '<user identification number>', card6Digits: '<6 last digits of card>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Amex</strong></summary>

```js
const credentials = { id: '<user identification number>', card6Digits: '<6 last digits of card>', password: '<password>' };
```

Supports fetching transactions from up to one year.
</details>

<details>
<summary><strong>Bank Yahav</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>', nationalID: '<user national ID>' };
```

Supports fetching transactions from up to six months.
</details>

<details>
<summary><strong>Beyhad Bishvilha</strong></summary>

```js
const credentials = { id: '<user identification number>', password: '<password>' };
```
</details>

<details>
<summary><strong>Behatsdaa</strong></summary>

```js
const credentials = { id: '<user identification number>', password: '<password>' };
```
</details>

<details>
<summary><strong>Pagi</strong></summary>

```js
const credentials = { username: '<user name>', password: '<password>' };
```
</details>

<details>
<summary><strong>OneZero (Experimental)</strong></summary>

Requires 2FA — see [Two-Factor Authentication](#two-factor-authentication).

```js
const credentials = {
  email: '<email>',
  password: '<password>',
  phoneNumber: '<phone number>',
  otpCodeRetriever: async () => '<otp code>',
  // or: otpLongTermToken: '<long-term token>'
};
```
</details>

## Known Projects

Projects built with this library:

| Project | Description |
| --- | --- |
| [Scipio](https://github.com/t0mer/scipio) | Self-hosted RESTful API wrapper for fetching Israeli bank and credit card transactions over HTTP. |
| [Israeli YNAB updater](https://github.com/eshaham/israeli-ynab-updater) | CLI for exporting bank data to CSVs formatted for [YNAB](https://www.youneedabudget.com). |
| [Caspion](https://github.com/brafdlog/caspion) | Automatically sends transactions from Israeli banks and credit cards to budget tracking apps. |
| [Finance Notifier](https://github.com/LiranBri/finance-notifier) | Script for sending custom financial alerts to multiple contacts and platforms. |
| [Moneyman](https://github.com/daniel-hauser/moneyman) | Automatically saves transactions from all major Israeli banks and credit card companies via GitHub Actions or self-hosted Docker. |
| [Firefly III Importer](https://github.com/itairaz1/israeli-bank-firefly-importer) | Imports bank data into [Firefly III](https://www.firefly-iii.org/), an open-source personal finance manager. |
| [Actual Budget Importer](https://github.com/tomerh2001/israeli-banks-actual-budget-importer) | Imports bank data into [Actual Budget](https://actualbudget.com/), an open-source personal finance manager. |
| [Clarify](https://github.com/tomyweiss/clarify-expences) | Full-stack personal finance app for tracking income and expenses. |
| [Asher MCP](https://github.com/shlomiuziel/asher-mcp) | Scrape and access your financial data with an LLM using the Model Context Protocol. |
| [Penny](https://sergey-bar.github.io/Penny/) · [source](https://github.com/Sergey-Bar/Penny) | Personal finance app for managing expenses, budgets and bank data. |
| [Awesome Open Source Israel](https://github.com/lirantal/awesome-opensource-israel) | Curated list of Israeli open-source projects, tools and resources. |

Built something interesting you want to share here? [Let us know](https://goo.gl/forms/5Fb9JAjvzMIpmzqo2).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for development setup, tests, and guidelines. Bug reports and feature requests can be opened in [GitHub Issues](https://github.com/eshaham/israeli-bank-scrapers/issues).

## License

[MIT](./LICENSE)
