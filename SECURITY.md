# Security Policy

## Supported versions

Security fixes are provided for the latest published `1.x` release of `israeli-bank-scrapers` and
`israeli-bank-scrapers-core`. Older major versions are not supported.

## Reporting a vulnerability

Do **not** open a public issue for security problems.

Report vulnerabilities privately through GitHub Security Advisories:
https://github.com/eshaham/israeli-bank-scrapers/security/advisories/new

Please include:

- the affected package and version,
- a description of the issue and its impact,
- minimal reproduction steps,
- any suggested fix or mitigation.

Never include real bank credentials, OTP codes, session tokens, account numbers, or unredacted
screenshots in a report. Use synthetic data and redact logs before attaching them.

## Scope

The full threat model, assets, trust boundaries, and required controls are documented in
[SECURITY-THREAT-MODEL.md](./SECURITY-THREAT-MODEL.md).

Reports about the following are in scope:

- credential, OTP, or session-token disclosure,
- unsafe handling of failure screenshots or debug logs,
- command injection or other workflow vulnerabilities,
- vulnerable production dependencies,
- authentication or authorization flaws in the library's own code.

Issues caused by a bank or credit-card provider changing its website, bot-detection system, or API
are regular bugs, not security vulnerabilities, unless they expose user data.

## Disclosure

We aim to acknowledge reports within 5 business days and to agree on a disclosure timeline with the
reporter. Please allow time for a fix and a coordinated release before publishing details.
