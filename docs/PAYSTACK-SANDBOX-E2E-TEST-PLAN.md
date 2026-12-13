# Paystack sandbox end-to-end test plan

## Purpose and safety boundary

This runbook verifies the hosted **sandbox** payment lifecycle only:

`checkout request → Paystack test checkout → signed webhook inbox → provider API verification → one balanced ledger posting → merchant timeline`

It does not authorize live payments, production credentials, real customer funds, payouts, settlement, FX, or custody. Run only against a clearly identified sandbox environment using Paystack test credentials (`sk_test_…`). Never paste credentials, PINs, card details, webhook secrets, access tokens, or full customer data into screenshots, GitHub issues, logs, or this document.

Do not run this plan against a live payment environment. If the hosted project cannot be positively confirmed as sandbox-only, stop.

## Before starting

- [ ] Confirm the deployment URL is the intended PAYBRIDGE sandbox deployment.
- [ ] Confirm the server-side Paystack key is a test key; do not reveal or copy its value.
- [ ] Confirm the webhook endpoint is configured in the Paystack test dashboard and points to the intended sandbox deployment.
- [ ] Confirm webhook signature validation is enabled at the receiving endpoint.
- [ ] Confirm the database and Edge Functions are the intended sandbox project.
- [ ] Use a dedicated test account and synthetic customer details.
- [ ] Record the deployment identifier, test date/time (UTC), and tester initials in the evidence table below. Do not record secrets or payment credentials.

If any check cannot be confirmed, mark the run **BLOCKED** rather than guessing.

## Test cases

### A. Checkout initialization and idempotency

1. Sign in using a dedicated sandbox merchant account.
2. Create one small sandbox payment request with a supported currency and synthetic customer email.
3. Confirm the response creates one pending payment intent and returns a Paystack-hosted test checkout URL.
4. Retry the exact same request with the same idempotency key.
   - Expected: same intent/reference is returned; no second intent is created.
5. Reuse that idempotency key with a changed amount or currency.
   - Expected: request is rejected with an idempotency conflict; the original intent remains unchanged.
6. Confirm a different merchant cannot retrieve or verify the first merchant's intent.

### B. Customer checkout and provider confirmation

1. Open the returned Paystack checkout URL in a separate browser session.
2. Complete the transaction only with Paystack's published test-mode instructions and test data.
3. Return to PAYBRIDGE.
   - Expected: the browser return alone does not mark the payment as paid.
4. Trigger or wait for the provider webhook and authoritative verification flow.
   - Expected: status changes only after server-side provider verification confirms reference, amount, and currency.

### C. Webhook authenticity and replay safety

- [x] A valid signed sandbox webhook is accepted into the webhook inbox (one hosted `charge.success` event is recorded as signature-verified and processed).
- [x] An invalid signature was rejected with HTTP 401 `invalid_webhook_signature` in an owner-run sandbox request test. The request was not accepted as a valid signed event.
- [ ] Re-delivering the same valid signed provider event to the endpoint does not create a second ledger posting. **NOT RUN at endpoint level.**
- [ ] A webhook with a mismatched provider transaction ID is not treated as a successful payment.
- [ ] An unsupported event type is safely ignored.
- [ ] A delayed or temporarily unavailable provider verification is retried through the retry queue; it does not become paid prematurely.
- [ ] A stale processing claim can be recovered without double-processing.

**Duplicate-protection evidence (limited):** a unique database index exists on provider code, environment and provider event ID. A direct database-level duplicate insert test left only the original inbox row. This does not prove that a valid signed webhook replay has been exercised through the live endpoint.

### D. Provider verification and ledger integrity

For the successful test payment, verify all of the following from trusted server/database evidence:

- [x] Provider API verification reports success for the recorded hosted `charge.success` flow (processor completed, intent is paid, and a ledger journal is linked).
- [x] Provider reference matches the local payment intent for the recorded hosted event.
- [x] Provider amount exactly matches the intent amount in minor units for the recorded hosted event.
- [x] Provider currency exactly matches the intent currency for the recorded hosted event.
- [x] Exactly one ledger transaction is linked to the recorded paid intent.
- [x] The journal is balanced: total debits equal total credits for the recorded paid intent (both hosted posted journals currently balance).
- [x] The journal is posted; database immutability protections are present. (A live mutation-rejection test is still not recorded.)
- [ ] Repeating verification or replaying the webhook does not create another journal.
- [ ] The merchant-facing timeline shows the same reference, amount, currency, and final status.

Do not use a UI balance alone as evidence of ledger correctness.

### E. Negative and exception paths

Where the sandbox provider permits these cases, exercise or use controlled test fixtures for:

- [ ] Provider reports pending/processing: intent remains non-paid.
- [ ] Provider reports failed: intent becomes failed and remains terminal.
- [ ] Amount mismatch: payment is not posted and is routed to review.
- [ ] Currency mismatch: payment is not posted and is routed to review.
- [ ] Reversed/refunded provider status: actionable manual review, never a clean successful match.
- [ ] Provider API timeout: state remains unknown/retryable; do not create a replacement intent blindly.
- [ ] Ledger posting failure after provider success: payment is visibly flagged for reconciliation; no false success is shown.

If a negative case cannot be generated safely with provider sandbox tools, mark it **NOT RUN**. Do not alter hosted financial records manually to simulate success.

## Scheduler and reconciliation observations (2026-12-13)

- Supabase function logs showed 55 POST calls to `process-paystack-webhook` at five-minute intervals during the observed 09:00–13:30 UTC window; all returned HTTP 200.
- The hosted database contains 2 completed reconciliation runs. Each run recorded 2 matched items and 0 exceptions (4 matched items total across both runs).
- The hosted database contains 2 paid intents, 2 posted ledger transactions and 4 ledger entries; both transactions are balanced.
- These observations show processor invocations and reconciliation outcomes in the observed window. They do not independently prove every retry/recovery edge case or valid signed endpoint replay.

## Evidence record

| Field | Value |
|---|---|
| Environment | Sandbox only |
| Deployment URL / deployment ID | |
| Supabase project identifier (non-secret) | |
| Test date/time (UTC) | |
| Tester | |
| Test payment reference (synthetic) | |
| Intent ID | |
| Provider transaction ID | |
| Final provider status | |
| Final PAYBRIDGE status | |
| Ledger transaction ID | |
| Debit total = credit total | |
| Duplicate posting check | |
| Overall result | BLOCKED / PASS / FAIL |

Attach only redacted screenshots or non-sensitive identifiers. Never attach secrets, full webhook payloads containing personal data, payment credentials, or unredacted logs.

## Pass criteria

The end-to-end gate passes only when:

1. All preflight sandbox checks are confirmed.
2. A real provider sandbox checkout completes.
3. A valid signed webhook is accepted and deduplicated.
4. PAYBRIDGE independently verifies the transaction with the provider API.
5. Reference, amount, and currency all match.
6. Exactly one balanced, immutable ledger journal is posted.
7. Duplicate/replay and relevant negative cases behave as expected.
8. The merchant UI agrees with the server-side evidence.
9. The test evidence is recorded and independently reviewed.

Unit tests, a successful build, a manually edited database row, a browser redirect, or a screenshot of a success page do **not** satisfy this gate.

## Stop conditions

Stop the run and mark it **FAIL** or **BLOCKED** if the environment might be live, credentials are not clearly test-only, webhook signatures cannot be verified, provider evidence is unavailable, amounts/currencies differ, duplicate ledger posting occurs, or the UI claims success without authoritative provider confirmation.

## Current status

**PARTIAL — hosted sandbox evidence exists, but the complete negative/replay/retry matrix is not yet recorded.**

Read-only hosted evidence checked on 2026-12-13:
- Two paid Paystack sandbox intents exist.
- One hosted `charge.success` webhook is recorded as signature-verified and processed; the other payment was confirmed through manual provider verification.
- Both posted ledger transactions are balanced (2 transactions, 4 entries).
- Two reconciliation runs completed, each with 2 matched items and 0 exceptions (4 matched items total).
- An owner-run invalid-signature request returned HTTP 401 `invalid_webhook_signature`.
- A database uniqueness constraint covers provider code, environment and provider event ID. A direct database-level duplicate insert test left one inbox row; a valid signed replay through the endpoint remains NOT RUN.
- Supabase logs showed 55 POST calls to the processor at five-minute intervals during the observed window, all HTTP 200.

The hosted scheduler observations do not prove all retry/recovery edge cases. The hosted amount/currency mismatch, provider-timeout, live ledger-mutation rejection, valid signed endpoint replay, and merchant timeline agreement cases remain NOT RUN or unverified. GitHub Actions status on the current main commit and byte-for-byte deployed-function/repository parity are also not established here.

Evidence context: Supabase project `rlksruiwklwgrekcsngx`. These are aggregate sandbox test records only; they do not prove the full negative/replay/retry matrix. Do not publish secrets or customer data in the evidence record.

Therefore the full sandbox E2E gate remains **PARTIAL**, not passed. The repository's automated tests and successful build are separate from these hosted provider checks.
