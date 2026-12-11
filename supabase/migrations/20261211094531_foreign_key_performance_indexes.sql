-- Add indexes to the referencing side of the five foreign keys flagged by
-- Supabase's performance advisor. Existing composite indexes do not cover
-- payment_intent_id by itself because it is not the leading column.
create index if not exists pb_payment_intents_ledger_transaction_id_idx
  on public.pb_payment_intents (ledger_transaction_id);

create index if not exists pb_reconciliation_items_ledger_transaction_id_idx
  on public.pb_reconciliation_items (ledger_transaction_id);

create index if not exists pb_reconciliation_items_payment_intent_id_idx
  on public.pb_reconciliation_items (payment_intent_id);

create index if not exists pb_reconciliation_resolutions_resolved_by_idx
  on public.pb_reconciliation_resolutions (resolved_by);

create index if not exists pb_reconciliation_runs_started_by_idx
  on public.pb_reconciliation_runs (started_by);
