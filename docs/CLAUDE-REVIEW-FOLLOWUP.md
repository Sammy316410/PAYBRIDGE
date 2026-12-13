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


## Implemented in the next audit-remediation branch

- Added a database trigger that blocks any attempt to move a refund-flagged payment intent back to `paid` or `reconciled`. The webhook processor and manual verification endpoint also stop automatic reposting when `metadata.refundReview` exists. Refunds remain manual-review only; no automatic reversal journal was introduced.
- Added authenticated per-user rate limits using the existing service-role-only database RPC: checkout creation (10/min), checkout verification (20/min), reconciliation POST (5/min), sandbox transfer (5/min), payment-event verification (20/min), fiat-intent listing (60/min), and bank-directory lookup (30/min). The shared helper fails closed if the limiter is unavailable.
- Restricted browser-facing Edge Function CORS headers to the PAYBRIDGE Cloudflare Worker origin, including the merchant ledger and reconciliation endpoints. Local development origins are not included in these production-only headers.
- Removed the `x-forwarded-for` fallback from public payment lookup; only the Cloudflare-provided `cf-connecting-ip` header is accepted as the rate-limit identity.
- Moved expired rate-limit bucket cleanup off the per-request hot path; cleanup runs every 100 requests for a key.
- Added a migration baseline for the legacy merchant/payment request, event and webhook tables, and aligned `supabase/schema.sql` with the `account_type` field used by its policies.
- Added Supabase password recovery using the hosted recovery link and a short-lived recovery session. The deployed Supabase Auth redirect allowlist must permit the PAYBRIDGE Worker URL with the `reset_password=1` query.
- Replaced third-party logo-like gift-card marks with generic catalogue labels. The brand names remain catalogue text only; there is no supplier integration or redeemable code.
- Re-labelled PAYBRIDGE-to-PAYBRIDGE as a fixed-recipient simulation and made clear that no live account lookup or funds movement occurs.
- Security Centre now displays the account number from the signed-in business profile instead of generating a random demo number.
- Updated account-number generation for future profiles to use PostgreSQL `gen_random_bytes` rather than `random()`. Existing assigned account numbers were intentionally left unchanged.

## Plan-tier note for the next independent review

The project owner reports that Supabase leaked-password protection is available only on a higher (Pro) plan and is not available on the current project plan. It remains disabled. Treat this as an account-plan limitation rather than a code defect in this review, and do not ask the developer to bypass plan restrictions. Reassess only if the Supabase plan changes. This does not mean password policy or recovery controls are fully production-grade.

## Still not production-ready

- Browser sessions still use `sessionStorage`; there is no HttpOnly-cookie backend session architecture.
- The payment PIN remains a browser-memory demo control and must never be represented as server-side authorization.
- Personal wallet balances, PAYBRIDGE internal transfers, airtime/data/TV/electricity and gift-card orders remain simulations. No wallet ledger, settlement, payout or live transfer rail exists.
- Refund handling remains manual review; there is no reversal journal. The new guard prevents a refund flag being silently overwritten, but does not reverse a posted journal.
- Existing account numbers were not rotated. CSPRNG generation applies to newly created accounts.
- The new SQL migrations must be applied to the hosted Supabase project after the code PR is reviewed and merged. Until then, production database behavior is unchanged.
- Supabase recovery redirect configuration, hosted negative-case tests, reconciliation run, deployed build identity and real-phone visual checks remain external/manual verification items.


## Hosted rollout status — 2026-12-13

- Remediation PR #10 was merged as `c5561c7c331e766c4e188df8fce19a51ed2b511e`. Its GitHub Build check passed Deno checking, `npm test`, and `npm run build`.
- The four database migrations were applied successfully to hosted Supabase project `rlksruiwklwgrekcsngx`. Hosted versions recorded are `20261213061104`, `20261213061106`, `20261213061108`, and `20261213061110`. PR #11 aligns local migration filenames to those hosted versions.
- Read-only SQL verification confirmed the four legacy tables exist, the refund-review guard trigger exists, the rate-limit RPC and account-number generator exist, and `service_role` no longer has TRUNCATE privilege on either ledger table.
- A rate-limit RPC smoke test returned `true` for a fresh test key. This did not exercise the browser or public HTTP path.
- Ten affected Edge Functions were redeployed and are ACTIVE: `create-fiat-checkout` v7, `verify-fiat-checkout` v8, `process-paystack-webhook` v9, `get-public-payment` v3, `merchant-reconciliation` v6, `paystack-sandbox-transfer` v3, `list-fiat-intents` v6, `list-paystack-banks` v5, `verify-payment-event` v6, and `merchant-ledger` v3.
- Cloudflare deployment workflow run `49075320218` completed successfully after PR #10 merged. The PR #11 change is migration filename alignment only.
- The Supabase advisor's only warning retrieved after the migrations was leaked-password protection disabled. Per the project owner's plan information, this setting is unavailable on the current plan; keep it recorded as a plan-tier limitation, not a code defect.

## Remaining limitations and manual verification

- No real Paystack webhook, replay, tampered signature, amount mismatch, or currency mismatch was sent to the hosted endpoint during this rollout.
- The refund-review guard was verified by trigger/function existence, not by inserting a production test payment and attempting a forbidden transition.
- Public rate limiting and CORS were not exercised through a live browser/HTTP request. Public lookup now fails closed if Cloudflare's `cf-connecting-ip` header is absent.
- Password recovery has been implemented, but the Supabase Auth redirect allowlist must include the deployed Worker URL with `reset_password=1`, and the reset flow still needs a real email test.
- Signup enforces an eight-character minimum in the UI; the server-side Supabase password minimum was not changed or verified.
- `webhook_endpoints` and `webhook_deliveries` are legacy schema tables only. Merchant-configurable webhook delivery is not implemented.
- Real-phone layout, keyboard/accessibility checks, hosted reconciliation, deployed `build-info.json` confirmation, and final live sandbox end-to-end checks remain outstanding.


## Re-audit remediation — commit `8af4603`

### Corrected after Claude identified a hosted signup regression

- Added forward migration `20261213130000_fix_account_number_generator_extension_schema.sql`. It replaces the account-number generator to call `extensions.gen_random_bytes(8)`, matching the hosted project's pgcrypto installation schema. The already-applied migration was not edited.
- Applied the forward migration to hosted Supabase. Direct SQL smoke test successfully generated both `PB-PER-` and `PB-BIZ-` account-number formats. This verifies the generator function itself, not full signup or email confirmation.
- Expanded `account_identity.test.sql` with a compatibility alias for plain local Postgres installations where pgcrypto is in `public`, then tests the production `extensions.gen_random_bytes` call path. The existing Personal and Business profile inserts also exercise the account-creation trigger.

### Rate-limit cleanup correction

- Added `20261213130001_probabilistic_rate_limit_pruning.sql`. Expired buckets are now pruned by a separate private cleanup function, invoked probabilistically (about 1% of requests) rather than waiting for an individual key to reach 100 requests.
- Added `rate_limit_cleanup.test.sql` to verify expired bucket deletion and that the configured request threshold is enforced.
- The migration has been applied to hosted Supabase. A hosted direct smoke test is still to be recorded after final branch validation.

### CORS configuration for previews

- Browser-facing authenticated functions and public payment lookup now read a comma-separated `PAYBRIDGE_ALLOWED_ORIGINS` environment variable and echo the request origin only when it exactly matches the allowlist.
- Production Worker origin and local Vite development origins remain built-in defaults. Preview origins must be explicitly added to the Supabase Edge Function secrets/environment as `PAYBRIDGE_ALLOWED_ORIGINS`; no wildcard `workers.dev` origin is accepted.
- This is configurable in code, but preview browser calls remain unverified until an actual preview origin is added and exercised.

### Additional regression tests

- Expanded `verified_payment_posting.test.sql` to assert that a payment intent carrying `metadata.refundReview` cannot be updated back to `paid`.
- Leaked-password protection remains a plan-tier limitation per the project owner's note; it is not classified as a code defect.
- Server-side password minimum, recovery email/redirect, hosted webhook negative tests, reconciliation, deployed build identity and real-phone checks remain external/manual gates.


## Hosted rollout after the `8af4603` re-audit

- PR #12 merged to `main` as `75db4e3dcba67910ce2e2d350dce09b4ecddd419`.
- The forward account-number migration was applied as hosted version `20261213062551`; rate-limit pruning migration was applied as `20261213062623`. Local migration filenames now match both hosted versions.
- Hosted SQL smoke test generated valid Personal and Business account-number formats through `public.pb_generate_account_number`.
- Hosted rate-limit smoke test: first request allowed, second request rejected at a limit of one. Expiry-prune smoke test removed one expired test bucket.
- GitHub Build check passed: Deno typecheck, `npm test`, and production Vite build.
- Cloudflare deployment workflow run `49076894627` succeeded for main commit `75db4e3dcba67910ce2e2d350dce09b4ecddd419`; the Build check workflow run `49076894635` also succeeded.
- Redeployed all nine browser-facing functions with the configurable CORS implementation. Current active versions: `create-fiat-checkout` v8, `list-fiat-intents` v7, `list-paystack-banks` v6, `merchant-ledger` v4, `merchant-reconciliation` v7, `paystack-sandbox-transfer` v4, `verify-fiat-checkout` v10, `verify-payment-event` v7, and `get-public-payment` v4.
- Deployed source inspection confirms `PAYBRIDGE_ALLOWED_ORIGINS` is read by both authenticated checkout and public payment lookup handlers. Production Worker and localhost origins are built-in; add any Cloudflare preview origin explicitly to this Supabase Edge Function environment variable before testing preview browser calls.
- The new pgTAP regression files are committed, but the SQL pgTAP suite has not been executed in CI or against hosted production data. The hosted SQL smoke tests above are separate checks and do not substitute for the complete SQL suite.

## Remaining external checks after the re-audit fix

1. Set `PAYBRIDGE_ALLOWED_ORIGINS` in Supabase Edge Function secrets if preview deployments need browser access; exact preview origins must be supplied, not wildcarded.
2. Set the Supabase Auth server-side minimum password length in the Dashboard; the frontend eight-character check is not a server-side policy.
3. Test the recovery email and redirect allowlist.
4. Run hosted sandbox webhook invalid-signature, replay, amount, currency and reference mismatch tests.
5. Run a hosted reconciliation and verify the deployed `/build-info.json` commit.
6. Test the public payment page and the complete Personal and Business signup flows on a real device.
7. Execute the pgTAP SQL suite against the isolated local Supabase database.

- Additional hosted trigger smoke test: inserted temporary Personal and Business auth/profile fixtures, confirmed both profile-insert triggers generated the correct account-number prefixes, then deleted both fixtures. Follow-up query confirmed zero leftover audit profiles.
