-- PAYBRIDGE Phase 3: durable idempotency, universal intents, webhook inbox and append-only ledger.
-- Apply with Supabase migration tooling. All money values in the ledger are integer minor units.
create extension if not exists pgcrypto;

create table if not exists public.pb_payment_intents (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete restrict,
  reference text not null,
  idempotency_key text not null,
  request_hash text not null,
  amount_decimal numeric(38,18) not null check (amount_decimal > 0),
  amount_minor numeric(38,0),
  currency_code char(3),
  asset_code text,
  network_code text,
  rail_type text not null check (rail_type in ('fiat_card','fiat_bank_transfer','fiat_mobile_money','fiat_ussd','fiat_qr','fiat_open_banking','crypto_wallet','provider_defined')),
  provider_code text,
  country_code char(2),
  status text not null default 'created' check (status in ('created','pending','processing','unknown','review','underpaid','overpaid','paid','failed','expired','cancelled','reconciliation_pending','reconciled')),
  provider_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, reference),
  unique (merchant_id, idempotency_key),
  check (
    (currency_code is not null and asset_code is null and network_code is null and amount_minor is not null)
    or
    (currency_code is null and asset_code is not null and network_code is not null and amount_minor is null)
  )
);
create index if not exists pb_payment_intents_merchant_created_idx
  on public.pb_payment_intents (merchant_id, created_at desc);
create index if not exists pb_payment_intents_status_idx
  on public.pb_payment_intents (status, updated_at);

create or replace function public.pb_guard_payment_intent_transition()
returns trigger language plpgsql set search_path = ''
as $pb$
declare
  v_allowed text[];
begin
  if new.status = old.status then return new; end if;
  v_allowed := case old.status
    when 'created' then array['pending','cancelled','expired']
    when 'pending' then array['processing','unknown','review','underpaid','overpaid','paid','failed','expired','cancelled','reconciliation_pending']
    when 'processing' then array['unknown','review','underpaid','overpaid','paid','failed','reconciliation_pending']
    when 'unknown' then array['processing','review','paid','failed','reconciliation_pending']
    when 'review' then array['pending','processing','paid','failed','underpaid','overpaid','reconciliation_pending']
    when 'underpaid' then array['pending','review','paid','failed','reconciliation_pending']
    when 'overpaid' then array['review','paid','reconciliation_pending']
    when 'paid' then array['reconciliation_pending','reconciled']
    when 'reconciliation_pending' then array['paid','failed','reconciled']
    else array[]::text[]
  end;
  if not (new.status = any(v_allowed)) then
    raise exception 'invalid_payment_status_transition:%->%', old.status, new.status;
  end if;
  new.updated_at = now();
  return new;
end;
$pb$;
drop trigger if exists pb_payment_intent_transition_guard on public.pb_payment_intents;
create trigger pb_payment_intent_transition_guard
before update of status on public.pb_payment_intents
for each row execute function public.pb_guard_payment_intent_transition();

create table if not exists public.pb_idempotency_records (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  idempotency_key text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  resource_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (scope, idempotency_key)
);

create table if not exists public.pb_provider_webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  provider_code text not null,
  environment text not null check (environment in ('sandbox','live')),
  provider_event_id text not null,
  event_type text not null,
  payload jsonb not null,
  signature_verified boolean not null default false,
  status text not null default 'received' check (status in ('received','processing','processed','ignored','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  last_error text,
  unique (provider_code, environment, provider_event_id)
);
create index if not exists pb_webhook_inbox_pending_idx
  on public.pb_provider_webhook_inbox (received_at)
  where status in ('received','failed');

create table if not exists public.pb_ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  ledger_code text not null,
  account_code text not null,
  currency_code char(3) not null,
  account_type text not null check (account_type in ('asset','liability','equity','income','expense')),
  created_at timestamptz not null default now(),
  unique (ledger_code, account_code, currency_code)
);

create table if not exists public.pb_ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  ledger_code text not null,
  external_reference text not null,
  idempotency_key text not null,
  currency_code char(3) not null,
  status text not null default 'pending' check (status in ('pending','posted','reversed')),
  description text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique (ledger_code, external_reference),
  unique (ledger_code, idempotency_key)
);

create table if not exists public.pb_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.pb_ledger_transactions(id) on delete restrict,
  account_id uuid not null references public.pb_ledger_accounts(id) on delete restrict,
  direction text not null check (direction in ('debit','credit')),
  amount_minor numeric(38,0) not null check (amount_minor > 0),
  created_at timestamptz not null default now()
);
create index if not exists pb_ledger_entries_transaction_idx
  on public.pb_ledger_entries (transaction_id);
create index if not exists pb_ledger_entries_account_idx
  on public.pb_ledger_entries (account_id, created_at desc);

-- Ledger entries may only reference an account in the same currency as the journal.
create or replace function public.pb_check_ledger_entry_currency()
returns trigger language plpgsql security definer set search_path = ''
as $pb$
declare
  v_transaction_currency char(3);
  v_account_currency char(3);
  v_transaction_status text;
begin
  select currency_code, status into v_transaction_currency, v_transaction_status
    from public.pb_ledger_transactions where id = new.transaction_id for update;
  select currency_code into v_account_currency
    from public.pb_ledger_accounts where id = new.account_id;
  if v_transaction_currency is null or v_account_currency is null
     or v_transaction_currency <> v_account_currency then
    raise exception 'ledger_entry_currency_mismatch';
  end if;
  if v_transaction_status <> 'pending' then
    raise exception 'ledger_transaction_is_immutable';
  end if;
  return new;
end;
$pb$;
drop trigger if exists pb_ledger_entry_currency_guard on public.pb_ledger_entries;
create trigger pb_ledger_entry_currency_guard
before insert or update on public.pb_ledger_entries
for each row execute function public.pb_check_ledger_entry_currency();

-- Posted transactions and their entries cannot be edited or deleted.
create or replace function public.pb_prevent_posted_ledger_mutation()
returns trigger language plpgsql set search_path = ''
as $pb$
declare
  v_transaction_id uuid;
  v_status text;
begin
  v_transaction_id := case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  select status into v_status from public.pb_ledger_transactions where id = v_transaction_id;
  if v_status = 'posted' then
    raise exception 'posted_ledger_entries_are_immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$pb$;
drop trigger if exists pb_ledger_entry_immutable_guard on public.pb_ledger_entries;
create trigger pb_ledger_entry_immutable_guard
before update or delete on public.pb_ledger_entries
for each row execute function public.pb_prevent_posted_ledger_mutation();

create or replace function public.pb_guard_ledger_transaction_mutation()
returns trigger language plpgsql set search_path = ''
as $pb$
begin
  if old.status = 'posted' then
    raise exception 'posted_ledger_transaction_is_immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$pb$;
drop trigger if exists pb_ledger_transaction_immutable_guard on public.pb_ledger_transactions;
create trigger pb_ledger_transaction_immutable_guard
before update or delete on public.pb_ledger_transactions
for each row execute function public.pb_guard_ledger_transaction_mutation();

create or replace function public.pb_post_ledger_transaction(p_transaction_id uuid)
returns public.pb_ledger_transactions
language plpgsql security definer set search_path = ''
as $pb$
declare
  v_transaction public.pb_ledger_transactions;
  v_entry_count integer;
  v_debits numeric(38,0);
  v_credits numeric(38,0);
begin
  select * into v_transaction
    from public.pb_ledger_transactions
    where id = p_transaction_id
    for update;
  if not found then raise exception 'ledger_transaction_not_found'; end if;
  if v_transaction.status = 'posted' then return v_transaction; end if;
  if v_transaction.status <> 'pending' then raise exception 'ledger_transaction_not_postable'; end if;

  select count(*),
         coalesce(sum(amount_minor) filter (where direction = 'debit'), 0),
         coalesce(sum(amount_minor) filter (where direction = 'credit'), 0)
    into v_entry_count, v_debits, v_credits
    from public.pb_ledger_entries where transaction_id = p_transaction_id;

  if v_entry_count < 2 then raise exception 'ledger_requires_at_least_two_entries'; end if;
  if v_debits <> v_credits then raise exception 'ledger_transaction_unbalanced'; end if;

  update public.pb_ledger_transactions
    set status = 'posted', posted_at = now()
    where id = p_transaction_id
    returning * into v_transaction;
  return v_transaction;
end;
$pb$;

-- All financial and provider-inbox records are server-only. Service role bypasses RLS.
alter table public.pb_payment_intents enable row level security;
alter table public.pb_idempotency_records enable row level security;
alter table public.pb_provider_webhook_inbox enable row level security;
alter table public.pb_ledger_accounts enable row level security;
alter table public.pb_ledger_transactions enable row level security;
alter table public.pb_ledger_entries enable row level security;

revoke all on public.pb_payment_intents, public.pb_idempotency_records,
  public.pb_provider_webhook_inbox, public.pb_ledger_accounts,
  public.pb_ledger_transactions, public.pb_ledger_entries
  from anon, authenticated;
revoke all on function public.pb_post_ledger_transaction(uuid) from public, anon, authenticated;
grant execute on function public.pb_post_ledger_transaction(uuid) to service_role;
grant all on public.pb_payment_intents, public.pb_idempotency_records,
  public.pb_provider_webhook_inbox, public.pb_ledger_accounts,
  public.pb_ledger_transactions, public.pb_ledger_entries to service_role;
revoke all on function public.pb_check_ledger_entry_currency() from public, anon, authenticated;
revoke all on function public.pb_guard_payment_intent_transition() from public, anon, authenticated;
revoke all on function public.pb_guard_ledger_transaction_mutation() from public, anon, authenticated;
revoke all on function public.pb_prevent_posted_ledger_mutation() from public, anon, authenticated;
