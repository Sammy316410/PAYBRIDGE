create table if not exists public.merchant_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null,
  contact_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.merchant_profiles enable row level security;
do $policies$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='merchant_profiles' and policyname='Merchants can create own profile') then
    execute 'create policy "Merchants can create own profile" on public.merchant_profiles for insert to authenticated with check ((select auth.uid()) = user_id)';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='merchant_profiles' and policyname='Merchants can read own profile') then
    execute 'create policy "Merchants can read own profile" on public.merchant_profiles for select to authenticated using ((select auth.uid()) = user_id)';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='merchant_profiles' and policyname='Merchants can update own profile') then
    execute 'create policy "Merchants can update own profile" on public.merchant_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)';
  end if;
end;
$policies$;
revoke all on public.merchant_profiles from anon;
grant select, insert, update on public.merchant_profiles to authenticated;

alter table public.merchant_profiles
  add column if not exists account_type text not null default 'business',
  add column if not exists account_number text;

create or replace function public.pb_generate_account_number(p_account_type text)
returns text language plpgsql security definer set search_path = ''
as $pb$
declare v_prefix text; v_number text;
begin
  if p_account_type not in ('personal', 'business') then raise exception 'invalid_account_type'; end if;
  v_prefix := case when p_account_type = 'personal' then 'PB-PER-' else 'PB-BIZ-' end;
  loop
    v_number := v_prefix || lpad(floor(random() * 10000000000)::bigint::text, 10, '0');
    exit when not exists (select 1 from public.merchant_profiles where account_number = v_number);
  end loop;
  return v_number;
end;
$pb$;

update public.merchant_profiles
set account_type = 'business', account_number = public.pb_generate_account_number('business')
where account_number is null;

alter table public.merchant_profiles
  alter column account_number set not null,
  add constraint merchant_profiles_account_type_check check (account_type in ('personal', 'business')),
  add constraint merchant_profiles_account_number_key unique (account_number);

create or replace function public.pb_guard_account_identity()
returns trigger language plpgsql security definer set search_path = ''
as $pb$
begin
  if tg_op = 'INSERT' then
    if new.account_type not in ('personal', 'business') then raise exception 'invalid_account_type'; end if;
    new.account_number := public.pb_generate_account_number(new.account_type);
    return new;
  end if;
  if new.account_type is distinct from old.account_type
     or new.account_number is distinct from old.account_number then
    raise exception 'account_identity_is_immutable';
  end if;
  return new;
end;
$pb$;

create trigger merchant_profiles_guard_identity
before insert or update on public.merchant_profiles
for each row execute function public.pb_guard_account_identity();

revoke all on function public.pb_generate_account_number(text) from public, anon, authenticated;
revoke all on function public.pb_guard_account_identity() from public, anon, authenticated;
