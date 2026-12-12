# PAYBRIDGE final audit follow-up

Updated after Claude's independent audit of merged commit `879ea0e`.

## Implemented in this follow-up

- Added a persistent database-backed rate limit to the public payment lookup: 60 requests per client IP per rolling 60-second window. The IP is SHA-256 hashed before storage; expired buckets are pruned by the atomic database function.
- Replaced wildcard CORS on `get-public-payment` with an allowlist for the production Worker origin and local development origins.
- Added a private rate-limit table with RLS enabled and no client-role table access. The RPC is executable only by `service_role`.
- Added `merchant-ledger` to `supabase/config.toml` with JWT validation delegated to its `withSupabase(auth: "user")` handler.
- Fixed public payment page typography, keyboard focus visibility, minimum touch target size, loading/error/status semantics and accessible button labels.
- Added focus-visible styling and minimum touch target sizes to authentication and wallet-flow surfaces.
- Added ISO currency exponent-aware minor-unit conversion and tests for zero-, two- and three-decimal currencies.
- Reconciled local migration filenames with the 12 hosted migration versions; removed the un-applied older duplicate foreign-key-index migration. Added the rate-limit migration using the hosted migration version.
- Confirmed a Content Security Policy meta tag already exists in `index.html`; additionally added Cloudflare Workers Static Assets `public/_headers` response headers for CSP (including `frame-ancestors 'none'`), X-Frame-Options, nosniff, Referrer-Policy and Permissions-Policy. Cloudflare applies `_headers` rules to static assets. The session still uses tab-scoped `sessionStorage`; this is not an HttpOnly-cookie architecture.

## Verified on hosted services

- Supabase migration history includes `20261212213531_public_payment_rate_limits`.
- `merchant-ledger` is active (v2) and now has a matching local config entry.
- `get-public-payment` was redeployed as version 2 with the persistent rate-limit check and origin allowlist.
- Cloudflare shows a new production Worker deployment after merge, but its version metadata does not include the source commit. The public `/build-info.json` must still be fetched and compared to the merge SHA before claiming exact production parity.

## Still requires manual or hosted verification

1. Update GitHub repository About description and homepage manually from `docs/GITHUB-ABOUT-METADATA.md`; the available GitHub connector cannot edit the About panel.
2. Open the deployed `/build-info.json` and confirm the commit matches the current merged `main` SHA.
3. Perform a real-phone visual click-through and capture responsive/contrast evidence.
4. Run hosted sandbox negative cases: invalid webhook signature, replay, amount/currency/reference mismatch, retry/recovery, and one reconciliation run. No fake evidence should be recorded.
5. Enable Supabase leaked-password protection in Auth settings; the available project tools do not expose that setting.
6. Add handler-level and browser end-to-end tests. Current CI's 72 unit tests do not replace those checks.
7. Review session token architecture before any production-money launch; the current prototype stores refresh tokens in `sessionStorage`.
8. Refund events remain manual-review only; no automatic ledger reversal is implemented.

## Demo wording

> PAYBRIDGE is a dual-account payment operations prototype. Business users can create Paystack sandbox checkout requests, verify provider events and inspect balanced ledger journals. Personal payment features are simulated. No live funds move.

Hosted evidence previously recorded two paid intents and two balanced journals, with one payment confirmed through the signed-webhook path and one via manual verification. Hosted reconciliation and negative-case evidence must not be claimed until actually run.
