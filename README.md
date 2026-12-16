# PAYBRIDGE

**Don't trust the screenshot. Verify the payment.**

PAYBRIDGE is a merchant payment-verification and reconciliation prototype. A Business user creates a payment request, the customer completes a hosted Paystack sandbox checkout, the backend verifies the provider's transaction, and the accepted result is recorded in a balanced double-entry ledger. A separate Personal account area contains sandbox wallet and transfer simulations; it is not part of the merchant workflow.

## Problem and initial customer

The initial customer is a small or growing merchant that accepts remote payments and needs to know whether a customer has actually paid before releasing an order or service. A screenshot, browser redirect or customer-submitted message is not reliable proof of settlement, while checking provider dashboards and matching records manually can be slow and error-prone.

PAYBRIDGE brings the core merchant workflow into one place: create a payment request, send the customer to a hosted Paystack test checkout, verify the transaction server-side, process signed provider events, record the verified result in a double-entry ledger, and reconcile payment records against provider outcomes. The intended impact is fewer fulfilment decisions based on unverified claims and a clearer audit trail for payment operations.

This is a prototype, not a measured production outcome. The initial Nigerian merchant workflow hypothesis is informed by the builder's everyday observations; no formal merchant interviews, merchant adoption, time savings or fraud reduction are claimed.

## Suggested judging walkthrough

**Quick preview without an account**
1. On the sign-in screen, choose **Back to the demo**.
2. Show the Business payment-links screen. Its sample records are illustrative only; they are not real provider transactions and do not update a ledger.

**Authenticated sandbox demonstration**
3. Sign in to a Business test account, create a payment request, open its hosted Paystack sandbox checkout, and verify the result with the provider.
4. Open the Business Operations workspace to show verified activity, the double-entry ledger and reconciliation.
5. Sign in separately to a Personal test account to show its distinct dashboard and PAYBRIDGE account-number transfer. Personal account-number transfers are sandbox ledger entries only.


## What is implemented

### Personal accounts
- Separate Personal sign-up, sign-in and dashboard.
- Persistent Personal account profile and generated `PB-PER-` sandbox identifier.
- Personal sandbox wallet with a database-backed operation record and isolated Personal ledger namespace.
- Payment activity and wallet-style views backed by the saved ledger; activity survives refresh. A payment PIN is not enabled.
- PAYBRIDGE-to-PAYBRIDGE account-number transfers post the sender debit and recipient credit together in the sandbox ledger.
- Bank-directory browsing and clearly labelled simulated transfer flows. Personal accounts do not execute provider-backed bank transfers. Airtime, data, TV and electricity tiles are not offered because no provider is connected.
- Gift cards, airtime, data, TV and electricity are not offered in the Personal dashboard because no fulfilment provider is connected.

### Business accounts
- Separate Business sign-up, sign-in and merchant dashboard.
- Persistent payment requests with unique references.
- Hosted Paystack test checkout and provider-side verification.
- Persistent Business account profile and generated `PB-BIZ-` sandbox identifier.
- Payment links, provider verification, a ledger view limited to verified Paystack payments, and reconciliation with amounts shown in currency units.
- The Business workspace has no wallet, transfers, gift cards or crypto options.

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

- Paystack checkout calls (and the Paystack test-transfer backend, which the Business screens no longer expose) must use test credentials. Live credentials are rejected by the server-side sandbox routes.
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
- Leaked-password protection is currently disabled at the Supabase Auth project level; the latest Supabase security audit still reports this warning.
- The current Vite prototype uses tab-scoped `sessionStorage` for its short-lived auth session. HSTS and browser response headers are hardened, but this does not replace the outstanding server-managed session redesign. The current auth approach is not production-grade.
- Ordinary incoming transfers to a merchant's existing bank account are not currently verified by PAYBRIDGE. This requires a separate authorised bank/payment-provider integration.

## Current verification evidence

The `main` branch is deployed to `https://paybridge.samuelobinna31.workers.dev` by GitHub Actions. See the Actions tab for the latest build and deployment results.

A read-only hosted Supabase audit on 2026-12-14 observed:
- **4 paid sandbox payment intents**, all 4 with a linked ledger transaction.
- **3 processed charge.success webhook events** with signature_verified = true.
- **11 posted ledger transactions** containing 22 entries at the 2026-12-14 audit; all 11 had equal debit and credit totals, with no unbalanced or incomplete posted transaction found at that time.
- **Latest reconciliation run** `e784e623-45ce-4afb-807d-3088cab49d4b`: completed 2026-12-14 10:35:13 UTC, 4 items, 4 matched, 0 exceptions. This run covers all 4 paid sandbox intents.

The project owner has reported completing Business UI checks and Personal sandbox wallet checks. These remain owner-reported checks, not independent visual QA; automated tests do not replace a complete manual browser walkthrough.

Hosted negative cases still requiring independent execution include a valid signed duplicate webhook replay, hosted amount/currency mismatch, provider timeout/recovery, and a ledger-mutation rejection. Automated unit coverage is not a substitute for hosted endpoint evidence.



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
- Add provider-side transaction listing to reconciliation; today it checks local payment records against Paystack and cannot find payments that have no local record.
- Implement production bank-transfer, refund/reversal, dispute and reconciliation operations with provider-backed tests.
- Complete accessibility, mobile-device and operational monitoring reviews.

**Do not use this prototype to collect or send real money.**
