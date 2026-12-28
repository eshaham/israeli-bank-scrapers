Contributing to Israeli Bank Scrapers
========

Thanks for taking the time to improve this project. This library depends on contributors who have
access to different banks and credit-card providers.

# How can I contribute?

Any kind of help is welcome, including bug reports, documentation, tests, and fixes.

Public exports, options, credentials, and result fields follow
[docs/API-STABILITY.md](./docs/API-STABILITY.md). Breaking changes need a major-release plan and a
deprecation cycle; bank-specific work should be additive.

Review expectations, verdict vocabulary, and the security checklist are in
[docs/REVIEWING.md](./docs/REVIEWING.md). The security threat model is in
[SECURITY-THREAT-MODEL.md](./SECURITY-THREAT-MODEL.md).

## Filing issues

Use the issue forms in `.github/ISSUE_TEMPLATE`. Include the package version, Node version, operating
system, and sanitized logs. Never include real credentials, OTP codes, tokens, account numbers, or
unredacted screenshots.

For security issues, follow [SECURITY.md](./SECURITY.md) instead of opening a public issue.

## Local setup

```sh
npm ci
```

To skip the Chromium download while developing shared infrastructure:

```sh
PUPPETEER_SKIP_DOWNLOAD=true npm ci
```

## Running tests

`npm test` works out of the box. Unit tests run, and live company tests are skipped when no test
credentials are configured.

```sh
npm test
npm run test:coverage
npm run type-check
npm run lint
npm run build
```

The coverage gate covers the shared helpers and the base scrapers. A new shared fix should include a
deterministic test that fails against the old behavior.

### Live tests with real credentials

Copy the template:

```sh
cp src/tests/.tests-config.tpl.js src/tests/.tests-config.js
```

The file is gitignored. Enable `companyAPI.enabled`, and uncomment the credentials of the companies
you want to test. `npm test` will then run the live tests for those companies.

For CI or a terminal without a local file, pass a JSON configuration through `TESTS_CONFIG`:

```sh
TESTS_CONFIG='{"options":{"startDate":"2024-01-01","showBrowser":false},"credentials":{"leumi":{"username":"user","password":"pass"}},"companyAPI":{"enabled":true}}' npm test
```

`npm run test:ci` does not create or overwrite `src/tests/.tests-config.js`; provide credentials
through `TESTS_CONFIG` or an existing local file.

### Timezone tests

The date helpers must behave the same in every process timezone:

```sh
npx cross-env TZ=UTC npm test -- --runInBand helpers/dates.test.ts
npx cross-env TZ=America/New_York npm test -- --runInBand helpers/dates.test.ts
npx cross-env TZ=Asia/Jerusalem npm test -- --runInBand helpers/dates.test.ts
```

### Running a specific suite

Use Jest's `--testNamePattern`:

```sh
npm test -- --testNamePattern="Leumi legacy scraper"
npm test -- --testNamePattern="BaseScraper.scrape lifecycle"
```

### Saving scraper results

Live tests can write results to CSV by setting a valid directory in `companyAPI.excelFilesDist`.

## Submitting pull requests

Keep each pull request focused. Do not include real credentials, tokens, account data, or unredacted
screenshots in code, tests, fixtures, or logs.

Before opening a PR:

```sh
npm run type-check
npm run lint
npm run test:coverage
npm run build
```

Use the pull request template. State explicitly whether the change touches a specific bank scraper or
only shared infrastructure. Shared changes to `waiting.ts`, `base-scraper.ts`, or `helpers/fetch.ts`
should be coordinated with open pull requests before merging.

### Shared code rules

- Do not call `moment.tz.setDefault()`. Use `ilMoment` from `src/helpers/dates.ts`.
- Production code must not import `moment` or `moment-timezone` outside `src/helpers/dates.ts`; ESLint enforces this.
- Do not include request bodies, headers, credentials, or tokens in error messages.
- Keep changes to bank-specific scrapers separate from shared reliability/HTTP/CI changes.

## Creating a new scraper

Look at an existing scraper first. Most scrapers inherit from `BaseScraperWithBrowser` and implement:

### `getLoginOptions()`

```ts
import { LoginResults, type PossibleLoginResults } from './base-scraper-with-browser';

function getPossibleLoginResults(): PossibleLoginResults {
  const urls: PossibleLoginResults = {};
  urls[LoginResults.Success] = [];
  urls[LoginResults.InvalidPassword] = [];
  urls[LoginResults.ChangePassword] = [];
  return urls;
}

function getLoginOptions(credentials) {
  return {
    loginUrl: '<LOGIN_URL>',
    fields: [
      { selector: '<USER_NAME_FIELD>', value: credentials.username },
      { selector: '<PASSWORD_FIELD>', value: credentials.password },
    ],
    submitButtonSelector: '<SUBMIT_BUTTON>',
    possibleResults: getPossibleLoginResults(),
  };
}
```

### `fetchData()`

Return a `ScraperScrapingResult`. See [`src/scrapers/base-scraper.ts`](./src/scrapers/base-scraper.ts)
for the base lifecycle and [`src/transactions.ts`](./src/transactions.ts) for the transaction schema.

## Publishing `israeli-bank-scrapers-core` to npm

1. Make sure everything is committed. `npm run prepare:core` runs `git reset --hard` and discards
   uncommitted changes.
2. Run `npm run prepare:core`. The script renames the package to
   `israeli-bank-scrapers-core`, switches the dependency to `puppeteer-core`, reinstalls, and rebuilds.
3. Run `npm publish`.
4. Run `npm run reset` to reset the changes.
