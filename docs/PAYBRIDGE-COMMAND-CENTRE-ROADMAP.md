# PAYBRIDGE Command Centre — Product Blueprint and Quality Gates

## Product ambition

PAYBRIDGE is intended to become a unified payment operations platform for individuals and businesses: collect through supported local and international payment methods, understand the status of every transaction, and manage payment operations from one coherent workspace.

The product must not claim universal coverage until each country, currency, provider, payment method, settlement route, and compliance requirement is independently supported and tested.

## Distinctive product thesis: Payment Command Centre

The differentiator to validate is not another payment link. It is a reliable cross-provider operations layer that helps a business answer:

1. What payment was requested?
2. Which provider and payment method handled it?
3. Has the provider independently confirmed it?
4. Has the payment been recorded exactly once?
5. What fees, currency, and settlement status apply?
6. If it is delayed, duplicated, underpaid, refunded, reversed, or disputed, what happened and what is the safe next action?

A single payment timeline should connect the request, provider checkout, provider events, verification evidence, ledger entries, reconciliation findings, and any resolution.

## Product principles

- Provider evidence, not screenshots or customer assertions, determines payment status.
- Idempotency must prevent duplicate payment and ledger posting.
- Amounts use integer minor units or exact decimal arithmetic; never binary floating-point for money calculations.
- Currency and asset codes remain explicit. No implicit FX or mixing USD, USDC, USDT, and NGN totals.
- A simulated event, sandbox payment, or sample balance must never be represented as live money or settlement.
- Failed, pending, expired, reversed, refunded, disputed, and needs-review states must remain distinct.
- Provider secrets stay server-side. Never expose credentials, PINs, or secret keys in browser code, Git, logs, or support messages.
- Every external provider integration must document country availability, currencies, methods, fees, settlement behavior, refunds, disputes, and sandbox coverage.
- No real-money movement, custody, FX execution, or regulated financial service is enabled by this prototype. Any future live capability requires legal, compliance, security, and provider approval.

## Proposed product areas

### 1. Payment collection
Payment requests, invoices, checkout links, customer checkout, supported payment methods, recurring requests where providers support them, and clear customer receipts.

### 2. Payment intelligence
Unified payment timeline, provider-backed status, evidence trail, duplicate detection, risk flags, payment exception explanations, and safe retry guidance. Any automated risk score must be explainable and must not silently block or approve a payment.

### 3. Money operations
Exact currency-aware ledger, provider fees, merchant payable balances, refunds/reversals, reconciliation, settlement visibility, exports, and audit history. Display balances must be backed by ledger data and clearly distinguish pending, available, and settled amounts.

### 4. Cross-border experience
Country-aware checkout and currency presentation, supported payment-method discovery, transparent FX quote/fee/expiry/confirmation flow, and provider-specific settlement expectations. Unsupported routes must be unavailable rather than simulated as real.

### 5. Merchant workspace
Business profile, team roles and permissions, customer/payment history, reporting, notifications, and accessible mobile-first workflows.

### 6. Developer and provider platform
Versioned provider adapters, webhook signing and replay protection, idempotent APIs, observability, provider health, sandbox fixtures, and integration documentation.

## Delivery sequence and hard quality gates

Work is delivered one vertical slice at a time. Do not start the next slice until the current slice passes its gate.

### Gate 0 — Baseline and scope
- Inventory production branch, open PRs, branches, migrations, deployed functions, secrets configuration (never reveal secret values), workflows, and deployment state.
- Establish a reproducible baseline: install, test, build, static checks, and current hosted demo smoke test where possible.
- Map every visible feature to its actual implementation and label it live, sandbox, simulated, preview, or unavailable.
- Record known failures and preserve the existing production demo.

### Gate 1 — Payment lifecycle correctness
- Define explicit lifecycle transitions and invalid-transition tests.
- Test exact amount/currency/reference matching, idempotency, duplicates, pending retries, timeouts, expired checkout, underpayment, overpayment, and provider API errors.
- Confirm that browser state cannot mark a payment paid.
- Confirm one verified payment can create at most one balanced ledger posting.

### Gate 2 — Provider-backed collection
- Complete a sandbox customer checkout from request creation to provider confirmation.
- Verify signed webhook ingestion, deduplication, asynchronous processing, callback verification, and retry recovery.
- Test webhook replay, invalid signature, delayed event, duplicate event, and provider outage.
- Do not label this gate passed from unit tests alone; require a recorded end-to-end sandbox run.

### Gate 3 — Ledger and reconciliation
- Prove balanced double-entry postings, immutable audit history, currency isolation, fee handling, and atomicity.
- Reconcile local intents against provider evidence.
- Exercise missing, duplicate, delayed, reversed, refunded, and mismatched provider records.
- Ensure unresolved exceptions remain visible and cannot silently become paid.

### Gate 4 — Customer and merchant experience
- Test the complete customer checkout journey and merchant journey on mobile and desktop.
- Validate accessibility, loading, error, empty, retry, and success states.
- Confirm shared links open the customer checkout, not the merchant dashboard.
- Verify copy/share actions and receipts.

### Gate 5 — Second provider integration
- Choose a provider based on supported countries, currencies, methods, sandbox quality, settlement, refunds, documentation, and commercial eligibility.
- Implement through the provider adapter contract.
- Run the same contract suite and end-to-end sandbox tests before enabling the provider in the UI.

### Gate 6 — Cross-border and advanced intelligence
- Add only evidence-backed country/method availability.
- Implement explicit FX quotes and transparent fees before any conversion capability.
- Add explainable exception/risk insights with audit trails and human review.
- Add provider health and routing only when failover behavior is safe, deterministic, and tested.

### Gate 7 — Release readiness
- Full regression suite, dependency/security review, migration review, RLS/permission review, secret scan, production build, accessibility and mobile checks.
- Manual end-to-end tests for every enabled provider route.
- Feature flags and rollback plan.
- Production release only after explicit approval and any required regulatory/provider approvals.

## Working rules

- All development begins on this isolated branch, not directly on the working production branch.
- Never delete or replace working features merely to simplify the home screen.
- Never merge an old branch wholesale when its base has diverged; compare and cherry-pick/reimplement only reviewed changes.
- Every feature gets tests for success, failure, retries, duplicates, permissions, and boundary conditions.
- A passing build is not proof of a working hosted payment flow.
- No production deployment, database migration, provider secret change, or live payment activation without explicit approval.
- Keep the public demo clearly sandbox-only.

## Current known baseline (from repository documentation and branch review)

- Production branch: `hackathon-financial-app-demo`.
- The latest production demo includes the seller-first workspace while retaining the original feature set under All features.
- The repository documents Paystack test-mode checkout, webhook processing, ledger posting, and reconciliation foundations.
- The repository explicitly says hosted Paystack checkout + webhook + ledger end-to-end testing remains incomplete.
- The crypto verifier is a sandbox event-field validator, not an independent blockchain verifier.
- The open universal-payment foundation PR documents that settlement-report import, unmatched provider transaction discovery, automated refunds/reversals, scheduled reconciliation, and complete end-to-end testing remain unfinished.
- The separate `paybridge-full` branch is not a clean drop-in replacement for production; it has diverged and must be reviewed selectively.

This document is a delivery contract, not a claim that the listed future capabilities already exist.
