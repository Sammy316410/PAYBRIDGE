# PAYBRIDGE

**Payments and payment verification, made clear.**

PAYBRIDGE is a dual-account payment-collection and verification prototype. It helps a business create a payment request, collect through a hosted Paystack sandbox checkout, verify the provider's confirmation, and see the result recorded in a balanced double-entry ledger. Personal tools are included as clearly labelled simulations.

## What is implemented

### Personal accounts
- Separate Personal sign-up, sign-in and dashboard.
- Persistent Personal account profile and generated `PB-PER-` sandbox identifier.
- Personal sandbox wallet with a database-backed operation record and isolated Personal ledger namespace.
- Payment activity, wallet-style views and a six-digit demo PIN gate.
- PAYBRIDGE-to-PAYBRIDGE fixed-recipient simulation.
- Bank-directory browsing and clearly labelled simulated transfer flows. Personal accounts do not execute provider-backed bank transfers.
- Gift-card catalogue and demo order flow.

### Business accounts
- Separate Business sign-up, sign-in and merchant dashboard.
- Persistent payment requests with unique references.
- Hosted Paystack test checkout and provider-side verification.
- The provider-backed Paystack sandbox transfer fixture is restricted to the Business-side demo path; it is not a personal bank-transfer service.
- Persistent Business account profile and generated `PB-BIZ-` sandbox identifier.
- Ledger-backed sandbox Business wallet operations, with available balance derived from posted ledger entries.
- Payment activity, receipts, webhook handling, reconciliation tools and a read-only ledger journal view. The ledger endpoint is restricted to authenticated Business accounts and only returns transactions linked to that merchant's own payment intents.
- Business-only controls for payment requests and webhook endpoints.

### Payment verification and ledger
- Signed Paystack webhook receiver with raw-body HMAC validation.
- Durable webhook inbox with deduplication and bounded retries.
- Processor checks the signature trust marker before handling an event.
- Charge-success events are verified again against Paystack's API, including reference, currency and exact minor-unit amount.
- Verified sandbox payments are posted through an atomic double-entry ledger function.
- Refund events are flagged for manual ledger review; automatic reversal is not implemented.
- Merchant-submitted crypto payloads remain unverified/review-only. No blockchain node or indexer independently verifies them.

## Important demo boundaries

This is a **sandbox demonstration**, not a live bank, wallet or payment service.

- Paystack checkout and transfer calls must use test credentials. Live credentials are rejected by the server-side sandbox routes.
- The currently supported Paystack checkout currency set is NGN, USD, GHS, KES and ZAR. Provider availability and country restrictions still apply.
- Bank directories for Nigeria, Ghana, South Africa and Kenya can be loaded through the provider-backed directory endpoint. The transfer execution path is restricted to Paystack's Nigeria sandbox test recipient fixture.
- US and UK bank names are preview directories only. They are not connected to bank rails, account verification or settlement.
- PAYBRIDGE-to-PAYBRIDGE transfers, gift cards, demo balances, receipts and other wallet utilities are simulations. They do not move funds and gift-card orders are not redeemable.
- No live transfers, custody, foreign-exchange conversion, cross-border settlement or real crypto payments are provided.
- A browser redirect or customer-submitted payload never proves that a payment succeeded.

## Security and data access

- Supabase Auth protects authenticated account access.
- Merchant profiles have owner-scoped RLS policies. Payment requests and webhook endpoints are restricted to the owning authenticated Business account.
- Internal webhook, idempotency, reconciliation and ledger tables have RLS enabled and are granted only to `service_role` and `postgres`; they intentionally have no direct `anon` or `authenticated` table grants. Access is through server-side functions.
- Paystack credentials remain in Supabase Edge Function secrets. The browser receives only the public Supabase key.
- The deployed webhook receiver validates signed test-mode events; the processor re-verifies the provider transaction before ledger posting.
- Leaked-password protection is currently disabled at the Supabase Auth project level. This remains a hardening item.
- The current Vite prototype uses tab-scoped `sessionStorage` for its short-lived auth session. This is suitable only for a hackathon prototype, not a production financial service. A real production service would require a separate security, privacy, compliance and session-architecture review.

## Current verification evidence

The official submission branch is `main`. Final-audit PR #14 was merged into `main` on 2026-12-14 as merge commit `b8a6c5f204d9f59cf622ce9b82e7c2abc3f2dfe3`. On the PR head `c61c5cd`, GitHub Actions Build check passed dependency installation, Deno type-checking of Edge Function entrypoints, `npm test` (**87 passed, 0 failed**), and `npm run build`; the isolated Supabase pgTAP database regression workflow also passed. These are PR-head checks; a separate post-merge GitHub Actions run is not claimed here. Cloudflare's API shows the `paybridge` Worker on a 100% production deployment created at 2026-12-14 04:46:50 UTC, shortly after the merge. The deployed build identity could not be independently read from `/build-info.json`, so exact source-to-production parity remains unverified. The combined GitHub status previously included a failed legacy Vercel check; Vercel is not the deployment target, so this is not an all-statuses-green claim.

Hosted Supabase checks recorded:
- A Paystack `charge.success` sandbox webhook with `signature_verified = true` and `status = processed`.
- Two paid sandbox payment intents and two posted ledger transactions.
- Both posted ledger transactions have matching debit and credit totals.

The project owner also reports completing all nine Business UI checks, including sandbox checkout, provider verification, ledger update and persistence after refresh, and separately confirmed the Personal sandbox wallet flow works. These are owner-run UI checks, not independent visual QA.

These checks demonstrate the sandbox flow only. They do not establish readiness to process real funds.

## Development

```bash
npm ci
npm run dev
npm test
npm run build
```

## Remaining work before any real-world financial service

- Enable and verify leaked-password protection when the Supabase project plan supports it.
- Replace tab-scoped browser session handling with a reviewed server-managed session design.
- Complete independent security testing, privacy review, threat modelling and compliance/legal assessment.
- Obtain appropriate regulated-provider partnerships and approvals before considering live payment rails.
- Add independent blockchain verification only if a supported chain/indexer integration is implemented.
- Implement production bank-transfer, refund/reversal, dispute and reconciliation operations with provider-backed tests.
- Complete accessibility, mobile-device and operational monitoring reviews.

**Do not use this prototype to collect or send real money.**
