# Reviewing pull requests

This project depends on contributors for bank coverage, and many changes cannot be
verified by the maintainer alone. A good review answers four questions:

1. Is the change correct for the stated problem, and does it preserve existing behavior?
2. Is it safe for credentials, account data, and the user's browser session?
3. Is it proven? Tests, a local gate, and where needed a real-account smoke.
4. Does it fit the current architecture and release policy?

Use the [security threat model](../SECURITY-THREAT-MODEL.md) as the security checklist.

## Verdicts

Use one of these in every review comment:

- **MERGE** — ready as-is; the owner can merge.
- **MERGE AFTER REBASE** — reviewed and correct, but the branch is behind or has a trivial conflict.
- **FIX** — the change is needed but has a concrete defect; list the minimal must-fix items.
- **REQUEST CHANGES** — needs author work or missing evidence before it can be judged.
- **SUPERSEDED** — another PR covers the same area better; name it and recommend closing after the author is told.
- **NEEDS INFO** — reproduce steps, target bank/version, or credentials-free logs are missing.
- **CLOSE CANDIDATE** — stale, conflicting, or abandoned; recommend closing only after owner approval and a notice period.

## Evidence

Fork pull requests usually show `action_required` for GitHub Actions. State that
CI did not run and include the local evidence:

```
PUPPETEER_SKIP_DOWNLOAD=true npm ci
npm run type-check
npm run lint
npx jest --ci
npm run build          # when the build or public API is affected
```

- Test against `.nvmrc` (Node 22.22.2), not only the reviewer's host Node.
- If the branch is behind `master`, merge `origin/master` locally and re-run. Never push that merge to a contributor branch.
- For a bug fix, show the regression test failing before the fix and passing after.
- For workflow changes, run `actionlint` and state the result.
- For a dependency bump, run `npm audit` and distinguish runtime from dev findings.

## Security checklist

- No password, OTP, token, cookie, or request body in `errorMessage`, logs, debug output, screenshots, or tests.
- Remote page or response values are passed as arguments to `page.evaluate`; CSS/XPath literals built from them are escaped.
- New optional output (screenshots, raw transactions, CSV, fixtures) is off by default and documented as sensitive.
- Fork PRs do not receive secrets; no workflow interpolates event fields into `run` scripts.
- Fixtures use synthetic values only.

## API and compatibility

- No breaking change to the public exports in a non-major release.
- A discarded promise in an error path is a defect; a missing `await` in a cleanup path is a defect.
- Browser-facing changes (selectors, login flow, user agent, cache, flags) need a real-account smoke or an explicit "not tested" note.

## Conflict clusters

Some areas attract multiple competing PRs. Review and merge one winner per sub-area; do not merge two competing implementations without a deliberate comparison:

- Visa Cal login/auth, transaction identifiers, and API transport.
- Isracard/Amex DigitalV3 migration vs. bot-protection fixes.
- Leumi login variants and investment/loan accounts.
- Beinleumi-group login and balance parsing.
- One Zero TLS/mTLS/idToken approaches.
- Puppeteer/toolchain upgrades and CI rewrites.

When a PR is superseded, say which PR wins, why, and whether the loser can be closed. Leave the decision to the owner.

## Real-account validation

Many changes need a bank account the reviewer does not have. Do not ask for
credentials in a PR. Instead:

- mark the PR `needs-real-account`;
- name the bank and the scenario (login, OTP, balance, transactions);
- ask a volunteer from the code-owner list;
- record the volunteer's result in the PR, without account data.

If no volunteer is available, the owner decides whether to merge with a "not
tested against a real account" note and a release-note caveat.

## Comments and throughput

- One actionable review comment per PR, plus follow-ups only when the head changes.
- No style-only comments; `npm run lint` and Prettier cover style.
- Prefer concrete evidence and file/line references over opinions.
- Reviews are public; never paste credentials, account numbers, or personal data.

## Merge policy

Merging, labels, assignments, and repository settings are maintainer actions.
Reviewers can recommend a verdict but cannot approve or merge on the owner's
behalf. Keep `master` green and do not release while a required check is red.
