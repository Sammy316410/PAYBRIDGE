# Supabase security and performance review — 2026-12-09

## Scope

Read-only review of the PAYBRIDGE Supabase project using the Supabase security, performance and health advisors plus PostgreSQL privilege catalog queries. No database objects, data, settings or secrets were changed.

## Findings and interpretation

### RLS enabled without policies — 11 tables

The advisor reports RLS enabled with no policies on `payment_events`, `pb_idempotency_records`, `pb_ledger_accounts`, `pb_ledger_entries`, `pb_ledger_transactions`, `pb_payment_intents`, `pb_provider_webhook_inbox`, `pb_reconciliation_items`, `pb_reconciliation_resolutions`, `pb_reconciliation_runs` and `webhook_deliveries`.

A read-only privilege check confirmed that `anon` and `authenticated` have no SELECT or INSERT privileges on these tables, while `service_role` has SELECT. This supports the current service-role-only access design; the advisor finding is informational rather than evidence of public table exposure. Do not add broad client policies just to silence the advisor.

### Leaked password protection disabled — warning

Supabase Auth's compromised-password protection is disabled. Enable it in the Supabase Auth security settings after reviewing the expected signup/password UX. This is a dashboard configuration task; it was not changed during this review.

### Five foreign-key indexes missing — performance

The advisor reports missing covering indexes for:
- `pb_payment_intents.ledger_transaction_id`
- `pb_reconciliation_items.ledger_transaction_id`
- `pb_reconciliation_items.payment_intent_id`
- `pb_reconciliation_resolutions.resolved_by`
- `pb_reconciliation_runs.started_by`

The repository contains a foreign-key performance-index migration, but the prior audit found that migration is not recorded in the live database migration history. Review its exact contents and migration history before applying it. Do not assume that an unrecorded migration is safe to run blindly.

### Unused indexes

The advisor also reports 17 unused indexes. These are not being removed: a new or lightly used application can legitimately have indexes with no recorded scans, and dropping them without workload evidence can degrade future query performance.

### Health advisor

No health advisor findings were returned.

## Release gates

1. Correct the confirmed posted-ledger mutation gap with a generated, reviewed migration and isolated database regression tests.
2. Review and apply appropriate foreign-key indexes through the normal migration workflow.
3. Enable leaked-password protection and verify the authentication experience.
4. Complete hosted Paystack sandbox checkout and webhook tests before claiming end-to-end payment readiness.

## Safety boundary

This review was read-only. No production database migration, policy change, Auth setting change, secret change, payment activation or deployment was performed.
