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

On final-audit PR #14 commit `f77405074aaf64f534863c2aa22ec0f6e9de24b3`:
- GitHub Actions Build check passed: Deno Edge Function type-check, `npm test` (**84 passed, 0 failed**), and `npm run build` all succeeded.
- This is PR CI evidence. It does not mean the branch has been merged or deployed to production.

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
