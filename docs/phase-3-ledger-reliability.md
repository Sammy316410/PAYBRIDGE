# PAYBRIDGE Phase 3 — Durable transactions, webhook inbox and ledger

## Research findings

- Provider webhook delivery is at-least-once in practice: Paystack retries failed deliveries and explicitly warns that resending is not idempotent; Flutterwave documents retries and recommends deduplicating repeated events.
- Webhook handlers should authenticate the signature, persist the event, acknowledge promptly and process asynchronously. A webhook notification is not itself final proof of payment.
- A financial ledger should enforce balanced debits and credits, atomic posting, idempotency, auditability and immutability after posting.
- Database uniqueness constraints are the final concurrency-safe boundary for idempotency; application-level "check then insert" alone can race.

Sources:
- Paystack webhook delivery, retries and duplicate events: https://paystack.com/docs/payments/webhooks/
- Flutterwave webhook retries and idempotency: https://developer.flutterwave.com/docs/webhooks
- Modern Treasury ledger guarantees: https://docs.moderntreasury.com/ledgers/docs/ledgers-guarantees
- Modern Treasury atomic ledger transactions: https://docs.moderntreasury.com/ledgers/docs/ledger-transactions-overview
- PostgreSQL constraints and unique indexes: https://www.postgresql.org/docs/current/ddl-constraints.html

## Implemented

- Universal payment-intent table with distinct fiat currency versus digital-asset fields.
- Unique merchant/reference and merchant/idempotency constraints.
- Idempotency response records scoped by operation.
- Provider webhook inbox uniquely keyed by provider, environment and provider event ID.
- Double-entry ledger account, transaction and entry tables.
- Integer minor-unit ledger amounts; currency-matching guard; atomic balanced posting function.
- Posted-ledger entry immutability guard.
- RLS enabled and browser roles revoked from all new financial/provider tables; posting RPC executable only by service role.
- Pure contract tests for balanced ledger entries, payment-state transitions, webhook deduplication and idempotent replay.

## Important implementation boundary

This migration is committed as source but must be applied to the connected Supabase project through a reviewed migration run before any app endpoint relies on these tables. No customer funds are held or moved by this migration. It creates accounting and processing records only.

## Acceptance criteria

- Duplicate provider events cannot be inserted twice for the same provider/environment/event ID.
- Reusing an idempotency key with a different request hash is rejected.
- A ledger journal cannot post unless it contains at least two entries and total debits equal total credits in the same currency.
- Posted ledger entries cannot be changed or deleted.
- Browser roles cannot read or write internal ledger, idempotency or provider inbox tables.
- Sandbox and live event identities cannot collide.
