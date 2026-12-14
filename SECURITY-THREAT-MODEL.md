# Security threat model

This document describes what `israeli-bank-scrapers` protects, where the trust
boundaries are, and which controls must hold when the library handles bank
credentials, one-time codes, and account data. It is the reference for security
review of pull requests that touch login, fetch, parsing, logging, or CI.

## Scope

In scope:

- The library code in `src/`: browser lifecycle, login, HTTP helpers, page
  parsing, transaction conversion, progress events, and error results.
- The npm packages published from `master` (`israeli-bank-scrapers` and
  `israeli-bank-scrapers-core`).
- The GitHub Actions workflows in `.github/workflows/` and the release path.

Out of scope:

- The host application that calls `createScraper()` and stores its own data.
- The banks' servers and the Chromium build used by Puppeteer.
- Network-level attacks that TLS does not mitigate, such as a compromised
  certificate authority or a compromised browser extension.

## Assets

| Asset | Why it matters | Where it exists |
| --- | --- | --- |
| Bank username, ID, user code, card digits | Direct account access | Function arguments, browser input fields |
| Bank password | Direct account access | Function arguments, browser input fields |
| OTP code / long-lived OTP token | Second-factor bypass | Function arguments, page URLs, API responses |
| Cookies and session tokens | Authenticated session takeover | Browser context, `page.evaluate` responses |
| Statements and balances | Financial and personal data | Parsed results, `includeRawTransaction`, CSV exports |
| Failure screenshots | Can show account data and balances | `storeFailureScreenShotPath` |
| Debug logs and progress events | Can leak identifiers if populated carelessly | `debug`, `onProgress` |
| Test fixtures and recordings | Can leak real customer data | `src/tests`, future fixture directories |

## Trust boundaries

```mermaid
flowchart LR
  Host["Host application"] -->|credentials, OTP| Lib["israeli-bank-scrapers"]
  Lib -->|typed input| Chrome["Chromium / Puppeteer"]
  Chrome -->|HTTPS| Bank["Bank web app and APIs"]
  Bank -->|HTML, JSON, errors| Chrome
  Chrome -->|page text, responses| Lib
  Lib -->|result, progress, errors| Host
  Lib -->|logs| Logs["stderr / CI logs"]
  Lib -->|screenshots, CSV| Disk["Optional local files"]
```

Every arrow that leaves the library is an output surface. Bank responses and
page text are untrusted input even over HTTPS: a bank page can change markup at
any time, and a compromised or intercepted response must not be able to change
selector semantics, inject code, or smuggle secrets into logs.

## Attacker profiles

1. **Remote content attacker** — controls a bank response or page fragment and
   tries to break out of a selector, XPath, or error message.
2. **Local artifact reader** — has read access to the host disk, CI logs, or a
   support bundle and looks for credentials, OTPs, or personal data.
3. **Malicious contributor or fork PR** — changes workflows or code to run
   commands, exfiltrate secrets, or weaken validation.
4. **Compromised dependency** — publishes a malicious version of a package in
   the build or runtime tree.
5. **Careless integration** — logs the whole result object, stores credentials in
   the `ScraperOptions`, or commits screenshots and fixtures.

## Leak surfaces and required controls

| Surface | What can leak | Required control | Current state |
| --- | --- | --- | --- |
| `ScraperScrapingResult.errorMessage` | Server text, request data, page content | Errors include status, URL, and a short reason; never credentials or request bodies | Fetch error redaction is being hardened; the parse-error paths are the main risk |
| `console` / `debug` output | Account identifiers, card identifiers, page text | Never log credentials, OTPs, tokens, request bodies, or full results; identifiers behind `DEBUG` only | Credentials are not logged; identifiers appear in opt-in `debug` output and must be treated as sensitive |
| `onProgress` payload | Anything a scraper adds to the event | Payload stays `{ type }` with no credentials or account data | Base scrapers emit only the event type; a test must guard the payload shape |
| Failure screenshot | Balances, names, account numbers | Opt-in through `storeFailureScreenShotPath`; documented as sensitive; never committed | Opt-in; path is caller-controlled and should be gitignored by the host |
| `includeRawTransaction` | Raw server objects and identifiers | Opt-in and documented as sensitive | Opt-in |
| CSV export (`exportTransactions`) | Full statements | Test helper only; requires an explicit local directory | Test-only, never part of the published runtime |
| Test fixtures and HAR files | Real customer data | Sanitized synthetic values only; review rule on every fixture PR | Recording and review process still to be added |
| CI logs | Secrets, tokens, request data | Least-privilege `permissions`, no secrets on fork PRs, no shell interpolation of event data | Workflows are being hardened; fork runs still require approval |
| npm package | Build or test artifacts with data | `--ignore-scripts` publish with provenance; no credentials in the repo | Publish path uses provenance; test files are currently still compiled into `lib` and are being removed |

## Invariants

These must hold for every release:

- **I1 — No credential or OTP in outputs.** No password, OTP, long-lived token,
  cookie, or authorization header appears in an error result, progress event,
  console output, or screenshot filename.
- **I2 — No credential persistence.** The library never writes credentials or OTPs
  to disk. Only the caller decides what to store, and only the long-lived OTP
  token is returned for that purpose.
- **I3 — Sensitive artifacts are opt-in.** Screenshots, raw transactions, and CSV
  exports are off by default and documented as containing personal data.
- **I4 — No unescaped remote data in code or selectors.** Remote values are
  passed as serialized arguments to `page.evaluate`, never interpolated into
  evaluated source, CSS, or XPath without escaping.
- **I5 — OTP lifecycle is in memory.** OTP codes live only for the duration of a
  login or token exchange; they are never logged or persisted.
- **I6 — CI is least privilege.** Workflows declare explicit `permissions`,
  never expose secrets to fork pull requests, and never interpolate untrusted
  event fields directly into `run` scripts.

## Controls in the code

- Credentials are only used to fill login fields (`fillInput`, `page.type`) and
  to build request payloads; they are not stored on the scraper after login.
- Progress events carry only the event type, and the base scraper emits a fixed
  set of lifecycle events.
- Remote values are never interpolated into `page.evaluate` source. When a CSS or
  XPath selector must be built from remote text, the text is escaped first, for
  example as an XPath string literal.
- Screenshots and raw transactions are behind explicit options.
- The release workflow publishes with `--ignore-scripts --provenance`, so the
  published tarball is not built by arbitrary install scripts.
- Fork pull requests do not receive repository secrets; workflows that need them
  are restricted to same-repository events.

## Known gaps

These are tracked security work, not accepted risks:

1. Browser-side fetch parse errors can include request data, extra headers, and
   page response text. These paths must be reduced to status, URL, and a short
   reason, with a regression test that fails if a secret reappears.
2. There is no automated guard yet that fails CI when a new error or log
   template interpolates a credential, OTP, token, request body, or header.
3. Debug logs can contain account and card identifiers. They are opt-in through
   `DEBUG`, but the documentation and redaction policy need to state that those
   logs are sensitive.
4. There is no fixture recording script or sanitization review rule for tests
   that use recorded bank responses.
5. Dependency and static analysis gates (`npm audit --omit=dev`, CodeQL,
   dependency review, secret scanning) are not all enforced on `master` yet.
6. Branch protection, required checks, and private vulnerability reporting are
   repository settings that maintainers must enable.

## Review checklist

For any change that touches credentials, OTPs, login, fetch, parsing, logging,
screenshots, or workflows:

- [ ] No credential, OTP, token, cookie, or request body is added to an error
      message, progress event, `console` call, or `debug` call.
- [ ] Remote values used in selectors or evaluated source are passed as
      arguments or escaped with a helper.
- [ ] New optional output (screenshot, raw data, export) is off by default and
      documented as sensitive.
- [ ] Tests assert that a known secret does not appear in the result, event, or
      log for the changed path.
- [ ] Workflow changes keep explicit least-privilege `permissions`, do not
      interpolate event fields into shell commands, and do not expose secrets to
      fork PRs.
- [ ] Fixtures and recordings use synthetic values only.

## Reporting

Report credential leaks, OTP handling flaws, workflow injection, and dependency
issues privately through
[GitHub Security Advisories](https://github.com/eshaham/israeli-bank-scrapers/security/advisories/new),
not in a public issue. Maintainers publish supported versions and response
targets in the repository security policy.
