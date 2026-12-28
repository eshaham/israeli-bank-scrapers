# Public API stability

This project is a library: consumers call `createScraper()`, read the result shape, and
store the long-lived OTP token. Changing those surfaces breaks real integrations, so
they follow the rules below. The security requirements are in
[SECURITY-THREAT-MODEL.md](../SECURITY-THREAT-MODEL.md); the review process is in
[REVIEWING.md](REVIEWING.md).

## Scope

The public API is everything exported from `src/index.ts`:

- `createScraper()` and the `Scraper` interface (`scrape`, `onProgress`, `triggerTwoFactorAuth`, `getLongTermTwoFactorToken`);
- `CompanyTypes`, `SCRAPERS`, and the company list;
- `ScraperOptions`, `ScraperCredentials`/`CompanyCredentials`, and `ScraperScrapingResult`/`ScraperLoginResult`;
- `getBrowserConfig()` and the deprecated `getPuppeteerConfig()`;
- the transaction/account result types exported through the package.

Internal modules under `src/helpers`, `src/scrapers/<company>`, and test utilities are not
public, even when they happen to be reachable through deep imports. Consumers must import
from the package root.

## Versioning

- **Major**: removing or renaming an export, changing a required option or credential
  field, changing the meaning of an existing result field, dropping a supported company,
  or removing a deprecated API.
- **Minor**: adding a company, adding an optional option, adding a new result field, adding
  an error type or progress event, adding a new credential variant for a new login flow.
- **Patch**: bug fixes and internal refactors with no intended API change.

New required fields, new required credential properties, and changed field semantics are
major changes even if TypeScript accepts them; type-level compatibility is not runtime
compatibility.

## Compatibility rules

- The typo aliases `ScaperLoginResult` (sic) and `ScaperScrapingResult` (sic) stay exported
  for backward compatibility. Do not "fix" the names without a major release.
- Result additions are optional fields; existing fields keep their names and meaning.
  A new field must be documented in the README and the release notes.
- New companies are added to `CompanyTypes`, `SCRAPERS`, and the factory as a minor change.
- New options are optional and default to the previous behavior.
- Errors keep the `success`/`errorType`/`errorMessage` shape. Consumers should branch on
  `errorType`, not on message text; message text may improve and never contains
  credentials or account data.
- Credentials are per company. A new login flow adds a credential variant; it must not
  change the shape used by another company.
- The long-lived OTP token is the only credential material returned to the caller. It must
  be treated as a password; the library never persists it.

## Deprecation

1. Mark the API with a `@deprecated` JSDoc tag that names the replacement and the removal
   release.
2. Keep it working for at least one minor release.
3. Document the migration in the README/release notes.
4. Remove it only in the next major release, after a final warning.

`getPuppeteerConfig()` is the current example: it is deprecated in favor of
`getBrowserConfig()` because its hard-coded Chromium revision does not follow the installed
Puppeteer version. It remains until the next major release.

## Browser configuration

The library may launch its own browser or accept an external `browser`/`browserContext`.
The launch options are part of the public contract (`showBrowser`, `args`, `executablePath`,
`defaultTimeout`, `loginTimeout`, `skipCloseBrowser`). Prefer `getBrowserConfig()` over
constructing a browser revision by hand.

## Proposing a change

Open an issue or a PR that states:

- which public export changes and why;
- whether it is breaking and the semver level;
- the migration path for consumers;
- the tests that cover both the old and the new behavior.

For a breaking change, expect a major-release plan and a deprecation cycle; do not ship it
as a patch to unblock a single bank fix. Bank-specific work should be additive.
