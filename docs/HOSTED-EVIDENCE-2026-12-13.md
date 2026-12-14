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
- The active `supabase-db-tests.yml` workflow runs for pushes and pull requests targeting `main`. The obsolete `ledger-db-tests.yml` workflow was removed during final submission cleanup. The main-branch `supabase-db-tests.yml` workflow remains the active isolated database regression workflow.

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

## Independent audit refresh — 2026-12-14

A subsequent read-only Supabase query observed the following current totals:

| Check | Result | Evidence source |
|---|---:|---|
| Paid sandbox intents | 4 | Read-only Supabase query |
| Paid intents with ledger link | 4 of 4 | Read-only Supabase query |
| Processed signed charge.success webhooks | 3 | Read-only Supabase query |
| Posted ledger transactions | 11 | Read-only Supabase query |
| Posted transactions balanced | 11 of 11 | Sum of debit and credit entries per posted transaction |
| Ledger entries | 22 | Read-only Supabase query |

Those two earlier runs were superseded by the completed Paystack sandbox reconciliation run `e784e623-45ce-4afb-807d-3088cab49d4b` on 2026-12-14 10:35:13 UTC. The latest run contains 4 items, 4 matched and 0 exceptions, covering all 4 currently paid sandbox intents.

The hosted invalid-signature 401 and unpaid-checkout observations remain owner-reported unless independently reproduced. A valid signed duplicate webhook replay, hosted amount/currency mismatch, provider timeout/recovery, and ledger-mutation rejection remain unverified.

Latest main commit `dfd6427ddea54d34e18d6b4cde40a3940a979d71` passed Build check #646 and Deploy run #46. The deployment log confirms `GITHUB_SHA` was embedded in `dist/build-info.json`, `/build-info.json` was uploaded, and Cloudflare version `2ea7e462-0750-4a4a-a5b7-6eb65d98b595` was deployed; Cloudflare's deployment API reported it at 100% traffic. A later Wrangler upload created version #87 (`b6c80083-cfad-49b7-9c57-530f2f7a869a`) at 100% traffic, but its metadata does not include a source commit. The public build-info endpoint was inaccessible to the verification environment, so exact source parity for version #87 remains unconfirmed.

All evidence is sandbox-only. No real funds were sent or received.

Deployment proof recorded after PR #22:
- GitHub Actions Build check #642: success.
- GitHub Actions Deploy PAYBRIDGE to Cloudflare #44: success for merge commit 383d42b2c425be60618a87fc0cd2e24ac316f819.
- Deployed Cloudflare version: 91f7f551-2da1-4d12-81c5-c8d0aeec5da2; deployment ID d88f6f21-91a5-4a3c-857f-62b0848dea8c; 100% traffic.
