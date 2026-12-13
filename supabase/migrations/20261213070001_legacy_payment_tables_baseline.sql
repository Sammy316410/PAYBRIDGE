-- Baseline legacy merchant/payment tables for fresh migration installs
-- Applied to the dedicated PAYBRIDGE Supabase project.
-- All exposed tables have RLS enabled. Verification events and webhook
-- deliveries are server-only; never grant browser roles access to them.

create extension if not exists pgcrypto;

create table if not exists public.merchant_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null,
  contact_email text,
  account_type text not null default 'business' check (account_type in ('personal','business')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete cascade,
  reference text not null,
  idempotency_key text,
  amount numeric(28, 10) not null check (amount > 0),
  asset text not null,
  network text not null,
  destination text not null,
  description text,
  status text not null default 'pending'
    check (status in ('pending','paid','underpaid','overpaid','expired','cancelled','review')),
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, reference)
);

create unique index if not exists payment_requests_merchant_idempotency_key_uidx
  on public.payment_requests (merchant_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists payment_requests_merchant_created_idx
  on public.payment_requests (merchant_id, created_at desc);
create index if not exists payment_requests_status_expires_idx
  on public.payment_requests (status, expires_at);

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_request_id uuid references public.payment_requests(id) on delete set null,
  merchant_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'sandbox',
  event_type text not null default 'payment.observed',
  transaction_hash text,
  amount numeric(28, 10),
  asset text,
  network text,
  destination text,
  reference text,
  confirmations integer not null default 0 check (confirmations >= 0),
  block_number bigint,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','review')),
  verification_reasons text[] not null default '{}',
  event_payload jsonb not null default '{}'::jsonb,
  observed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists payment_events_network_tx_hash_uidx
  on public.payment_events (lower(network), transaction_hash)
  where transaction_hash is not null;
create index if not exists payment_events_request_created_idx
  on public.payment_events (payment_request_id, created_at desc);
create index if not exists payment_events_merchant_idx
  on public.payment_events (merchant_id, created_at desc);

create table if not exists public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  description text,
  secret_hash text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists webhook_endpoints_merchant_idx
  on public.webhook_endpoints (merchant_id, created_at desc);

create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  endpoint_id uuid not null references public.webhook_endpoints(id) on delete cascade,
  merchant_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid references public.payment_events(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued','delivered','failed','retrying')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz,
  last_response_code integer,
  last_error text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists webhook_deliveries_endpoint_idx
  on public.webhook_deliveries (endpoint_id, created_at desc);
create index if not exists webhook_deliveries_event_idx
  on public.webhook_deliveries (event_id);
create index if not exists webhook_deliveries_merchant_idx
  on public.webhook_deliveries (merchant_id, created_at desc);

create index if not exists webhook_deliveries_queue_idx
  on public.webhook_deliveries (status, next_attempt_at)
  where status in ('queued','retrying');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

drop trigger if exists merchant_profiles_set_updated_at on public.merchant_profiles;
create trigger merchant_profiles_set_updated_at before update on public.merchant_profiles
for each row execute function public.set_updated_at();
drop trigger if exists payment_requests_set_updated_at on public.payment_requests;
create trigger payment_requests_set_updated_at before update on public.payment_requests
for each row execute function public.set_updated_at();
drop trigger if exists webhook_endpoints_set_updated_at on public.webhook_endpoints;
create trigger webhook_endpoints_set_updated_at before update on public.webhook_endpoints
for each row execute function public.set_updated_at();

alter table public.merchant_profiles enable row level security;
alter table public.payment_requests enable row level security;
alter table public.payment_events enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;

drop policy if exists "Merchants can read own profile" on public.merchant_profiles;
create policy "Merchants can read own profile" on public.merchant_profiles
for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Merchants can create own profile" on public.merchant_profiles;
create policy "Merchants can create own profile" on public.merchant_profiles
for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Merchants can update own profile" on public.merchant_profiles;
create policy "Merchants can update own profile" on public.merchant_profiles
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Merchants can read own payment requests" on public.payment_requests;
drop policy if exists "Merchants can create own payment requests" on public.payment_requests;
drop policy if exists "Merchants can update own payment requests" on public.payment_requests;
drop policy if exists "Business accounts can read own payment requests" on public.payment_requests;
drop policy if exists "Business accounts can create own payment requests" on public.payment_requests;
drop policy if exists "Business accounts can update own payment requests" on public.payment_requests;
create policy "Business accounts can read own payment requests" on public.payment_requests
for select to authenticated using (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);
create policy "Business accounts can create own payment requests" on public.payment_requests
for insert to authenticated with check (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);
create policy "Business accounts can update own payment requests" on public.payment_requests
for update to authenticated using (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
) with check (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);

drop policy if exists "Merchants can read own webhook endpoints" on public.webhook_endpoints;
drop policy if exists "Merchants can create own webhook endpoints" on public.webhook_endpoints;
drop policy if exists "Merchants can update own webhook endpoints" on public.webhook_endpoints;
drop policy if exists "Business accounts can read own webhook endpoints" on public.webhook_endpoints;
drop policy if exists "Business accounts can create own webhook endpoints" on public.webhook_endpoints;
drop policy if exists "Business accounts can update own webhook endpoints" on public.webhook_endpoints;
create policy "Business accounts can read own webhook endpoints" on public.webhook_endpoints
for select to authenticated using (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);
create policy "Business accounts can create own webhook endpoints" on public.webhook_endpoints
for insert to authenticated with check (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);
create policy "Business accounts can update own webhook endpoints" on public.webhook_endpoints
for update to authenticated using (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
) with check (
  (select auth.uid()) = merchant_id and exists (
    select 1 from public.merchant_profiles mp
    where mp.user_id = (select auth.uid()) and mp.account_type = 'business'
  )
);

revoke all on public.merchant_profiles, public.payment_requests, public.payment_events,
  public.webhook_endpoints, public.webhook_deliveries from anon, authenticated;
grant select on public.merchant_profiles to authenticated;
grant insert (user_id, business_name, contact_email, account_type) on public.merchant_profiles to authenticated;
grant update (business_name, contact_email) on public.merchant_profiles to authenticated;
grant select on public.payment_requests to authenticated;
grant insert (
  merchant_id, reference, idempotency_key, amount, asset, network,
  destination, description, expires_at, metadata
) on public.payment_requests to authenticated;
grant update (description, expires_at, metadata) on public.payment_requests to authenticated;
grant select (id, merchant_id, url, description, enabled, created_at, updated_at)
  on public.webhook_endpoints to authenticated;
