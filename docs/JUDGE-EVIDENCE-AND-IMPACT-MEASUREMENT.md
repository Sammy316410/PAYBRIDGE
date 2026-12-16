# PAYBRIDGE — judge evidence and impact measurement

## Purpose
This document separates demonstrated prototype behaviour from hypotheses and future work. It is designed to help a reviewer verify the submission without relying on founder claims.

## The problem and the product boundary
A merchant needs to distinguish a customer's claim that a payment was made from authoritative confirmation that the payment provider accepted the exact transaction. PAYBRIDGE's current demonstrator addresses this through a hosted Paystack sandbox checkout, provider-side verification, signed webhook processing, ledger posting and reconciliation.

The observed Nigerian account-number transfer workflow is the motivating problem hypothesis. The current application does **not** independently observe credits arriving in a merchant's existing bank account. An authorised bank, wallet or account-information integration is required before PAYBRIDGE can claim that capability.

## Evidence classification
| Claim | Classification | What a judge can inspect |
|---|---|---|
| Payment request creation | Implemented in sandbox | Business dashboard and payment intent |
| Hosted Paystack checkout | Implemented in test mode | Provider-hosted test checkout |
| Server-side reference/currency/amount verification | Implemented in code and automated tests | Verification function and test suite |
| Signed webhook validation and deduplication | Implemented in code and automated tests | Webhook receiver and inbox constraints |
| Double-entry ledger posting | Implemented | Ledger function, migration and balanced journal |
| Merchant reconciliation | Implemented; hosted historical evidence exists | Reconciliation view and dated evidence snapshot |
| Ordinary incoming bank-transfer verification | Not implemented | Requires authorised provider integration |
| Personal wallet transfers | Simulated ledger activity | Clearly labelled sandbox records |
| Fraud/dispute reduction | Not measured | Requires a merchant pilot and baseline |
| Merchant adoption or willingness to pay | Not established | Requires actual merchant participation |

## What to measure in a merchant pilot
Do not report any of these as achieved until collected. Use a consent-based pilot with a documented baseline and the same measurement definitions before and after PAYBRIDGE.

1. **Payment confirmation time:** elapsed time between the customer initiating payment and the merchant obtaining authoritative confirmation. Report median and 90th percentile, segmented by payment method.
2. **Unmatched payment rate:** number of incoming transactions that cannot be confidently linked to a sale divided by all incoming transactions in the measurement period.
3. **Manual reconciliation time:** staff minutes spent matching payment records to sales, measured over comparable operating periods.
4. **Exception rate:** payments requiring human review because of amount, reference, currency, duplicate, timeout or provider-status exceptions, divided by all attempted payments.
5. **False fulfilment prevention:** count of attempted fulfilment decisions blocked because provider confirmation was absent or mismatched. Do not equate this with fraud prevented unless fraud is independently established.
6. **Operational adoption:** active merchant users and eligible transactions processed, with the denominator and pilot duration stated.

For each metric, retain the sample size, observation dates, data source, exclusions and calculation. Do not publish customer-identifying transaction data. Obtain consent and minimise personal data.

## Hosted negative-case release gate
The following checks must be run against the deployed sandbox endpoint with test credentials and a disposable test merchant. Capture request IDs, timestamps, HTTP outcomes, intent status, webhook inbox state and ledger row counts. Never use live credentials or real funds.

- Replay the same valid signed webhook. Expected: duplicate recognised; exactly one ledger posting.
- Submit a correctly signed event whose provider amount differs from the intent. Expected: payment not accepted; no ledger posting.
- Submit a correctly signed event whose currency differs from the intent. Expected: payment not accepted; no ledger posting.
- Simulate provider verification timeout and retry the same intent. Expected: no duplicate debit/credit or duplicate ledger posting; state remains recoverable.
- Verify a refund event. Expected: manual-review state is visible and no automatic reversal is claimed.

A passing unit test is not a substitute for this hosted evidence. Record each test as PASS only after inspecting the deployed database state.

## Security and operational gates before real-money use
- Replace browser-readable token storage with a reviewed server-managed session design and CSRF protections.
- Complete independent security review and dependency/secret scanning.
- Enable leaked-password protection when the Supabase plan supports it.
- Obtain provider approval and complete required compliance, KYC/KYB, fraud, dispute, refund and settlement controls.
- Add operational alerting, backup/restore validation, incident procedures and key rotation.
- Keep all current demonstrations sandbox-only until these gates are completed.

## Judge Q&A — concise, honest answers

**Does PAYBRIDGE verify a transfer into my existing UBA or OPay account?**  
Not yet. Today's demo verifies Paystack sandbox checkout transactions. Ordinary incoming-account verification requires an authorised integration that can report the receiving account's credits.

**Is the money real?**  
No. Provider checkout and provider-backed transfer operations are test-mode only. Personal wallet movements are sandbox ledger entries.

**What happens if a customer shows a screenshot?**  
A screenshot is not accepted as payment proof. In the demonstrated flow, PAYBRIDGE relies on the provider's server-side transaction verification and checks the reference, currency and exact amount before ledger posting.

**Have you reduced fraud or disputes?**  
We have not measured a reduction. The prototype is designed to reduce reliance on unverified payment claims. A merchant pilot is needed to measure outcomes.

**What is technically different from a basic payment link?**  
The prototype connects a payment request to provider verification, signed webhook processing, idempotent double-entry ledger posting and reconciliation records.

**What is the next proof point?**  
Complete hosted negative-case tests, then secure an authorised incoming-payment data integration and run a measured merchant pilot.

## Release integrity
The evidence snapshot dated 2026-12-14 is historical. Do not present its counts as current live totals. A new hosted read-only snapshot must be taken before using updated counts in a pitch.
