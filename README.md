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

The official submission branch is main. Documentation PR #21 was merged on 2026-12-14 as commit 3a3a108d588e66b060d20a7f9ee848a868e59f09; its Build check passed dependency installation, Deno Edge Function type-checking, npm test, and npm run build. This was a documentation-only change and did not require a new application deployment.

A read-only hosted Supabase audit on 2026-12-14 observed:
- **4 paid sandbox payment intents**, all 4 with a linked ledger transaction.
- **3 processed charge.success webhook events** with signature_verified = true.
- **11 posted ledger transactions** containing 22 entries; all 11 have equal debit and credit totals, with no unbalanced or incomplete posted transaction found.
- **2 completed reconciliation runs**, each covering 2 items; all 4 recorded items were matched with 0 exceptions.

**Reconciliation limitation:** those two runs pre-date the two newest paid intents. The 4 matched items must not be described as reconciliation coverage of all 4 currently paid intents. Run a fresh authenticated Business reconciliation batch and inspect its result before making that claim.

The project owner reports completing all nine Business UI checks and separately confirming the Personal sandbox wallet flow works. These remain owner-reported UI checks, not independent visual QA.

**Production source-to-deployment parity is verified for the current release.** After PR #22 merged as commit 383d42b2c425be60618a87fc0cd2e24ac316f819, GitHub Actions Deploy PAYBRIDGE to Cloudflare run #44 completed successfully for that commit. Its log confirms the workflow embedded GITHUB_SHA in dist/build-info.json, uploaded /build-info.json, and deployed version 91f7f551-2da1-4d12-81c5-c8d0aeec5da2. Cloudflare's deployment API independently reports that version at 100% production traffic. The public endpoint itself was not readable from the audit environment, but the exact-commit workflow and matching Cloudflare version establish the release path. The Git-connected Cloudflare Workers Build remains a preview path, not the production deployment path.

Hosted negative cases still requiring independent execution include a valid signed duplicate webhook replay, hosted amount/currency mismatch, provider timeout/recovery, and a ledger-mutation rejection. Automated unit coverage is not a substitute for hosted endpoint evidence.

The combined GitHub status previously included a failed legacy Vercel context. Vercel is not the deployment target; do not describe all status contexts as green.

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
