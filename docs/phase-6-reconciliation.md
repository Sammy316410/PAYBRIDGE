# Phase 6 — Reconciliation foundation

This phase establishes a durable, auditable record of the comparison between a local payment intent, an authoritative provider transaction snapshot, and the corresponding posted ledger transaction.

## What is included

- Provider transaction and ledger transaction references on payment intents.
- Reconciliation runs scoped by provider and environment.
- Immutable reconciliation findings with exact local/provider amount and currency snapshots.
- Append-only operator resolution history. A resolution never overwrites the original finding.
- A pure reconciliation contract that detects missing records, amount/currency/status mismatches, unavailable provider states, and missing/unposted/mismatched ledger entries.
- Integer minor-unit comparisons only; no floating-point money arithmetic.

## Safety boundary

A webhook is a notification, not settlement evidence. Reconciliation findings do not automatically move a payment to paid, create a ledger entry, issue a refund, or trigger a payout. Those actions require separately verified server-side workflows and explicit audit trails.

## Remaining in Phase 6

- Provider-side transaction import and pagination.
- Server-side run orchestration and batch persistence.
- Atomic ledger posting linked to verified successful payments.
- Authenticated merchant/admin exception views and audited resolution actions.
- Scheduled reconciliation and end-to-end provider tests.

The schema and contract are the foundation, not a claim that the full reconciliation workflow is already live.
