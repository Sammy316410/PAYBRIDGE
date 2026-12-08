# Phase 6 — Reconciliation foundation

This phase establishes a durable, auditable comparison between a local payment intent, an authoritative provider transaction snapshot, and the corresponding posted ledger transaction.

## Implemented

- Provider transaction and ledger transaction references on payment intents.
- Reconciliation runs scoped by provider and environment.
- Immutable reconciliation findings with local/provider amount, currency and status snapshots.
- Append-only operator resolution history. A resolution never overwrites the original finding.
- A pure reconciliation contract for missing records, amount/currency/status mismatches, unavailable provider states, and missing/unposted/mismatched ledger entries.
- A deployed sandbox-only `reconcile-paystack` Edge Function. It verifies each selected local Paystack intent directly against Paystack's API, compares exact minor-unit amounts and currency, checks any linked ledger transaction and persists a run plus findings.\n- An atomic `pb_post_verified_payment` database function that creates merchant-scoped provider-clearing and merchant-payable accounts, writes balanced double-entry journal entries, posts the journal and links it to the payment intent in one transaction.\n- Both the hosted-checkout verification path and webhook processor now call the atomic ledger-posting function before treating a verified Paystack payment as paid.\n- An authenticated merchant reconciliation endpoint supports reading only the signed-in merchant's findings and manually running paginated batches of up to 25 of their own Paystack sandbox intents.\n- The merchant dashboard now has a reconciliation view with run, refresh and next-batch controls.
- Bounded batch size (maximum 25 local intents per invocation), optional ISO date window, and service-secret-only invocation.

## Important limits

- This first worker reconciles local intents against provider verification by reference. It does not yet import the provider's full transaction/settlement report, so it cannot independently discover provider transactions that have no local intent.
- Existing successful payments without a linked posted ledger transaction are intentionally recorded as `ledger_missing`. New verified Paystack successes are posted to the ledger atomically by the provider verification paths.
- Provider reversals/refunds are routed to manual review. No automatic refund, reversal, payout, FX conversion or settlement is performed.
- The worker is deployed but has not yet completed an end-to-end test against configured Paystack sandbox credentials.
- Scheduled reconciliation is not configured. It must be added only after manual verification and retry policy review.

## Safety boundary

A webhook is a notification, not settlement evidence. Reconciliation findings do not automatically move a payment to paid, create a ledger entry, issue a refund, or trigger a payout. Provider verification is authoritative for the provider transaction, but ledger posting and settlement remain separate workflows.

All money comparisons use integer minor units; no floating-point arithmetic is used.
