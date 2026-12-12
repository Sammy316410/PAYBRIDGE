# Claude review follow-up

This branch addresses the review of `main` at `09520e2`. Changes are isolated on `fix/claude-review-and-product-polish`; the Cloudflare production deployment has not been run from this branch. The first CI run caught a nested Supabase relation typing issue in the new ledger endpoint; that issue was fixed and the endpoint redeployed as version 2.

## Implemented in this branch

- Added an authenticated, read-only `merchant-ledger` Edge Function. It requires a Business account, scopes ledger transactions through the signed-in merchant's own payment intents, and returns journal lines with debit/credit totals and a balance check.
- Added a Ledger section to the Business dashboard. It displays posted journal entries and makes the balanced state visible without exposing ledger tables directly to browser roles.
- Deployed the new read-only `merchant-ledger` Edge Function to Supabase as version 1. It is not yet used by the Cloudflare UI until this branch is merged and the UI deployment is updated.
- Raised every `font-size` and CSS `font` shorthand in `src/personal-home.css` that was below 12px. A source scan after the change found zero remaining font-size declarations or font shorthands below 12px.
- Added visible `:focus-visible` styling and 44px minimum touch targets to Personal and Business interactive controls.
- Improved low-contrast Business dashboard metadata and status badge text colors; this is a source-level correction, not a complete WCAG audit.
- Removed the stale `netlify.toml` configuration and external Google Fonts imports from the main app stylesheets.
- Changed the Cloudflare GitHub Actions workflow to deploy from `main`, use `npm ci`, run tests and build, and publish `dist/build-info.json` containing the source commit and workflow run ID.
- Updated the pitch to preserve the dual-account story while keeping the merchant payment-verification workflow central.
- Corrected the evidence statement: two paid intents and two balanced journals are hosted; only one payment currently has a verified webhook row.
- Added `docs/GITHUB-ABOUT-METADATA.md` with the accurate GitHub About description and Cloudflare homepage URL.

## Still needs verification or manual action

1. Merge this branch only after CI passes. A merge to `main` will trigger the configured Cloudflare production deployment; that production action has not been run from this branch.
2. After deployment, open `https://paybridge.samuelobinna31.workers.dev/build-info.json` and confirm its `commit` equals the merged `main` SHA. Until then, production commit parity is not established.
3. Update the GitHub repository About description and website manually using the values in `docs/GITHUB-ABOUT-METADATA.md`; the available GitHub connection does not expose an About metadata update operation.
4. Re-run GitHub CI on the corrected branch and confirm Deno type-check, unit tests and Vite build all pass. Do not merge while the latest check is red.\n5. Run hosted sandbox negative cases (invalid signature, replay, amount/currency/reference mismatch and retry/recovery) and at least one reconciliation run. Do not insert fabricated evidence.
6. Test the deployed UI at actual mobile viewport sizes and re-check contrast with rendered screenshots/accessibility tooling. CSS-only checks are not a substitute.
7. Add a persistent rate limit/abuse control to `get-public-payment`. Its wildcard CORS and current lack of rate limiting remain an open P2 finding; no unreliable in-memory limiter was added.
8. Review session handling. The prototype still uses tab-scoped `sessionStorage`. Confirm whether a Content Security Policy is actually configured before claiming CSP protection; this is not a production session architecture.
9. Reconcile migration-history drift separately after comparing the hosted migration ledger and repository migration files. No schema history was rewritten in this change.

## Demo wording

Use this evidence-led line:

> Our hosted sandbox has recorded two paid transactions and two balanced ledger journals, including one payment confirmed through the signed-webhook path.

Do not say both payments were webhook-confirmed, and do not claim hosted reconciliation or negative-case testing until those runs are recorded.
