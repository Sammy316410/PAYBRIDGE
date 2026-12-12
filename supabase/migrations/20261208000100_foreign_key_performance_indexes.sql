-- Add indexes for foreign keys identified by the Supabase performance advisor.
-- Safe additive change; apply through a reviewed migration, not ad-hoc production SQL.
create index if not exists pb_payment_intents_ledger_transaction_id_idx
  on public.pb_payment_intents (ledger_transaction_id)
  where ledger_transaction_id is not null;

create index if not exists pb_reconciliation_items_ledger_transaction_id_idx
  on public.pb_reconciliation_items (ledger_transaction_id)
  where ledger_transaction_id is not null;

create index if not exists pb_reconciliation_items_payment_intent_id_idx
  on public.pb_reconciliation_items (payment_intent_id)
  where payment_intent_id is not null;

create index if not exists pb_reconciliation_resolutions_resolved_by_idx
  on public.pb_reconciliation_resolutions (resolved_by);

create index if not exists pb_reconciliation_runs_started_by_idx
  on public.pb_reconciliation_runs (started_by)
  where started_by is not null;
