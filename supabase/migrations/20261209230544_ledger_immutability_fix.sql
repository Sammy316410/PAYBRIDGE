-- Preserve append-only ledger journals. Both source and destination journals
-- are locked in UUID order before an entry can be moved or changed.
create or replace function public.pb_check_ledger_entry_currency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $pb$
declare
  v_old_status text;
  v_new_status text;
  v_transaction_currency char(3);
  v_account_currency char(3);
begin
  if tg_op = 'INSERT' then
    select status, currency_code
      into v_new_status, v_transaction_currency
      from public.pb_ledger_transactions
      where id = new.transaction_id
      for update;
    if not found then raise exception 'ledger_transaction_not_found'; end if;
    if v_new_status <> 'pending' then
      raise exception 'ledger_transaction_is_immutable';
    end if;
  else
    perform 1
      from public.pb_ledger_transactions
      where id in (old.transaction_id, new.transaction_id)
      order by id
      for update;

    select status into v_old_status
      from public.pb_ledger_transactions
      where id = old.transaction_id;
    if not found then raise exception 'ledger_transaction_not_found'; end if;
    if v_old_status <> 'pending' then
      if v_old_status = 'posted' then
        raise exception 'posted_ledger_entries_are_immutable';
      end if;
      raise exception 'ledger_transaction_is_immutable';
    end if;

    select status, currency_code
      into v_new_status, v_transaction_currency
      from public.pb_ledger_transactions
      where id = new.transaction_id;
    if not found then raise exception 'ledger_transaction_not_found'; end if;
    if v_new_status <> 'pending' then
      raise exception 'ledger_transaction_is_immutable';
    end if;
  end if;

  select currency_code into v_account_currency
    from public.pb_ledger_accounts where id = new.account_id;
  if v_transaction_currency is null or v_account_currency is null
     or v_transaction_currency <> v_account_currency then
    raise exception 'ledger_entry_currency_mismatch';
  end if;
  return new;
end;
$pb$;

create or replace function public.pb_prevent_posted_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $pb$
declare
  v_old_status text;
  v_new_status text;
begin
  if tg_op = 'DELETE' then
    select status into v_old_status
      from public.pb_ledger_transactions
      where id = old.transaction_id
      for update;
    if not found then raise exception 'ledger_transaction_not_found'; end if;
    if v_old_status <> 'pending' then
      if v_old_status = 'posted' then
        raise exception 'posted_ledger_entries_are_immutable';
      end if;
      raise exception 'ledger_transaction_is_immutable';
    end if;
    return old;
  end if;

  perform 1
    from public.pb_ledger_transactions
    where id in (old.transaction_id, new.transaction_id)
    order by id
    for update;

  select status into v_old_status
    from public.pb_ledger_transactions
    where id = old.transaction_id;
  if not found then raise exception 'ledger_transaction_not_found'; end if;
  if v_old_status <> 'pending' then
    if v_old_status = 'posted' then
      raise exception 'posted_ledger_entries_are_immutable';
    end if;
    raise exception 'ledger_transaction_is_immutable';
  end if;

  select status into v_new_status
    from public.pb_ledger_transactions
    where id = new.transaction_id;
  if not found then raise exception 'ledger_transaction_not_found'; end if;
  if v_new_status <> 'pending' then
    raise exception 'ledger_transaction_is_immutable';
  end if;
  return new;
end;
$pb$;

create or replace function public.pb_guard_ledger_transaction_mutation()
returns trigger
language plpgsql
set search_path = ''
as $pb$
begin
  if old.status <> 'pending' then
    if old.status = 'posted' then
      raise exception 'posted_ledger_transaction_is_immutable';
    end if;
    raise exception 'ledger_transaction_is_immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$pb$;
