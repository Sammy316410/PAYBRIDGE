# Hosted sandbox evidence — 2026-12-13

This record separates database/log evidence from owner-observed UI results. Sandbox only; no real funds.

## Hosted evidence

| Check | Result | Evidence source |
|---|---|---|
| Paid sandbox intents | 2 | Read-only Supabase audit |
| Cancelled test intents | 10 | Read-only Supabase audit |
| Processed signed webhook | 1 `charge.success` event | Supabase database |
| Ledger | 2 posted transactions, 4 entries; both balanced | Supabase database |
| Paid intents missing ledger link | 0 | Supabase invariant query |
| Amount-to-ledger mismatches | 0 | Supabase invariant query |
| Reconciliation | 2 completed runs; 2 matched items each; 0 exceptions | Supabase database |
| Retry processor calls | 55 POSTs between 09:00 and 13:30 UTC, about every 5 minutes; all HTTP 200 | Supabase function logs |
| Invalid signature | HTTP 401 `invalid_webhook_signature` | Owner-run hosted test; not independently reproduced |
| Duplicate protection | Unique constraint on provider, environment and provider event ID; DB-level duplicate insert retained one row and test row was removed | Database + owner-run test |
| Unpaid checkout | Verification returned unsuccessful; dashboard remained awaiting; no ledger entry created | Owner-observed hosted UI test |

## CI and deployment

On `main` commit `544d7ea7a3131a43dfed13b9008ac2cafccf9fad`:
- Build check passed, including dependency installation, Deno Edge Function type-check, `npm test`, and `npm run build`.
- Cloudflare deployment workflow completed successfully.
- Combined commit status still reports a failed legacy Vercel check. Vercel is not the deployment target; do not claim all status contexts are green.

On final-audit PR #14 commit `2f4e7f81f469b97a40450b7ae092825771642d71` (2026-12-14):
- GitHub Actions Build check passed: dependency installation, Deno Edge Function type-checking, `npm test` (**87 passed, 0 failed**), and `npm run build`.
- The production build completed with **0 CSS syntax warnings** after the truncated font imports were repaired.
- The Supabase database regression workflow started an isolated local Supabase stack, applied the committed migrations, and completed the pgTAP suite successfully ("All tests successful.").
- Cloudflare Workers Builds completed successfully for the PR preview. This is a preview build, not a production deployment.
- PR #14 was subsequently merged into `main` on 2026-12-14 as merge commit `b8a6c5f204d9f59cf622ce9b82e7c2abc3f2dfe3`. The PR-head checks above passed before merge; this record does not claim a separate post-merge GitHub Actions run.
- The active `supabase-db-tests.yml` workflow runs for pushes and pull requests targeting `main`. The separate legacy `ledger-db-tests.yml` remains restricted to `paybridge-command-centre`; it is not the only database-test workflow.

## Post-merge deployment observation — 2026-12-14

- Cloudflare API reports the `paybridge` Worker production deployment routing 100% of traffic to one version, created at 04:46:50 UTC after the PR #14 merge.
- The Cloudflare deployment/version metadata returned by the API does not expose the Git commit SHA. The public `/build-info.json` endpoint could not be fetched from the available verification environment. Therefore, production availability is confirmed at the Cloudflare control-plane level, but exact parity with merge commit `b8a6c5f` is **not verified**.

## Not verified yet

- Valid signed duplicate webhook replay through the hosted endpoint.
- Hosted Paystack amount-mismatch and currency-mismatch cases.
- Hosted provider timeout and recovery behaviour.
- Live ledger mutation rejection.
- Byte-for-byte parity between deployed Edge Functions and repository source.
- Independent visual review of the mobile UI.
- Dependency, secret, XSS and CSRF scans.

## Scope

PAYBRIDGE remains a sandbox prototype. Personal wallet transfers, balances, gift cards and utility actions are simulations. There are no live payouts, settlement, FX conversion, custody, or blockchain-verified crypto payments. The full hosted sandbox E2E gate remains **PARTIAL**.
