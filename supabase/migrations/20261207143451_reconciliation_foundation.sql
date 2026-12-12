-- PAYBRIDGE Phase 6: durable reconciliation runs, findings and audited resolutions.
alter table public.pb_payment_intents
  add column if not exists provider_transaction_id text,
  add column if not exists ledger_transaction_id uuid references public.pb_ledger_transactions(id) on delete restrict;

create unique index if not exists pb_payment_intents_provider_transaction_unique
  on public.pb_payment_intents(provider_code, provider_transaction_id)
  where provider_code is not null and provider_transaction_id is not null;

create table if not exists public.pb_reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  environment text not null check (environment in ('sandbox','live')),
  run_type text not null check (run_type in ('manual','scheduled','provider_import')),
  status text not null default 'running' check (status in ('running','completed','completed_with_exceptions','failed')),
  window_start timestamptz,
  window_end timestamptz,
  started_by uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  summary jsonb not null default '{}'::jsonb,
  error_code text,
  check (window_end is null or window_start is null or window_end >= window_start)
);
create index if not exists pb_reconciliation_runs_provider_idx
  on public.pb_reconciliation_runs(provider_code, environment, started_at desc);

create table if not exists public.pb_reconciliation_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.pb_reconciliation_runs(id) on delete restrict,
  payment_intent_id uuid references public.pb_payment_intents(id) on delete restrict,
  provider_reference text,
  provider_transaction_id text,
  finding text not null check (finding in (
    'matched','missing_provider_record','missing_local_intent','amount_mismatch',
    'currency_mismatch','status_mismatch','ledger_missing','ledger_unposted',
    'ledger_amount_mismatch','verification_unavailable','manual_review'
  )),
  local_status text,
  provider_status text,
  local_amount_minor numeric(38,0),
  provider_amount_minor numeric(38,0),
  local_currency_code char(3),
  provider_currency_code char(3),
  ledger_transaction_id uuid references public.pb_ledger_transactions(id) on delete restrict,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (payment_intent_id is not null or provider_reference is not null)
);
create unique index if not exists pb_reconciliation_items_run_intent_unique
  on public.pb_reconciliation_items(run_id, payment_intent_id)
  where payment_intent_id is not null;
create index if not exists pb_reconciliation_items_finding_idx
  on public.pb_reconciliation_items(finding, created_at desc);
create index if not exists pb_reconciliation_items_run_idx
  on public.pb_reconciliation_items(run_id, created_at);

-- Resolution is append-only: corrections never erase the original finding.
create table if not exists public.pb_reconciliation_resolutions (
  id uuid primary key default gen_random_uuid(),
  reconciliation_item_id uuid not null references public.pb_reconciliation_items(id) on delete restrict,
  resolved_by uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('confirm_provider_record','mark_for_follow_up','link_ledger_transaction','dismiss_false_positive')),
  notes text not null check (length(trim(notes)) between 3 and 2000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pb_reconciliation_resolutions_item_idx
  on public.pb_reconciliation_resolutions(reconciliation_item_id, created_at desc);

create or replace function public.pb_prevent_reconciliation_mutation()
returns trigger language plpgsql set search_path = ''
as $pb$
begin
  raise exception 'reconciliation_audit_records_are_immutable';
end;
$pb$;
drop trigger if exists pb_reconciliation_item_immutable_guard on public.pb_reconciliation_items;
create trigger pb_reconciliation_item_immutable_guard
before update or delete on public.pb_reconciliation_items
for each row execute function public.pb_prevent_reconciliation_mutation();
drop trigger if exists pb_reconciliation_resolution_immutable_guard on public.pb_reconciliation_resolutions;
create trigger pb_reconciliation_resolution_immutable_guard
before update or delete on public.pb_reconciliation_resolutions
for each row execute function public.pb_prevent_reconciliation_mutation();

alter table public.pb_reconciliation_runs enable row level security;
alter table public.pb_reconciliation_items enable row level security;
alter table public.pb_reconciliation_resolutions enable row level security;

revoke all on public.pb_reconciliation_runs, public.pb_reconciliation_items,
  public.pb_reconciliation_resolutions from anon, authenticated;
grant all on public.pb_reconciliation_runs, public.pb_reconciliation_items,
  public.pb_reconciliation_resolutions to service_role;
revoke all on function public.pb_prevent_reconciliation_mutation() from public, anon, authenticated;
