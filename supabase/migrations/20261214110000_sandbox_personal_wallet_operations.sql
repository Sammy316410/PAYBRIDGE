-- Atomic sandbox-only personal wallet ledger operations.
-- No bank, card, payout, or payment rails are connected.

create or replace function public.pb_post_sandbox_personal_wallet_operation(
  p_user_id uuid, p_operation text, p_amount_minor numeric, p_currency_code text,
  p_idempotency_key text, p_reference text, p_counterparty text default null, p_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $pb$
declare
  v_ledger_code text; v_currency char(3); v_wallet_id uuid; v_funding_id uuid;
  v_incoming_id uuid; v_outgoing_id uuid; v_transaction_id uuid;
  v_existing public.pb_ledger_transactions; v_balance numeric(38,0); v_description text;
begin
  if p_user_id is null then raise exception 'personal_wallet_user_required'; end if;
  if p_operation is null or p_operation not in ('sandbox_topup','sandbox_receive','sandbox_send','sandbox_transfer','sandbox_withdrawal') then
    raise exception 'personal_wallet_operation_not_allowed';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor <> trunc(p_amount_minor) or p_amount_minor > 100000000000000 then
    raise exception 'personal_wallet_amount_invalid';
  end if;
  if p_currency_code is null or upper(trim(p_currency_code)) not in ('NGN','USD') then raise exception 'personal_wallet_currency_invalid'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{12,100}$' then raise exception 'personal_wallet_idempotency_key_invalid'; end if;
  if p_reference is null or p_reference !~ '^[A-Za-z0-9_-]{10,120}$' then raise exception 'personal_wallet_reference_invalid'; end if;
  if length(coalesce(p_counterparty,'')) > 100 or length(coalesce(p_note,'')) > 160 then raise exception 'personal_wallet_text_too_long'; end if;
  if p_operation <> 'sandbox_topup' and nullif(trim(coalesce(p_counterparty,'')),'') is null then raise exception 'personal_wallet_counterparty_required'; end if;
  if not exists (select 1 from public.merchant_profiles where user_id=p_user_id and account_type='personal') then
    raise exception 'personal_account_required';
  end if;

  v_currency := upper(trim(p_currency_code))::char(3);
  v_ledger_code := 'personal:' || p_user_id::text;
  insert into public.pb_ledger_accounts(ledger_code,account_code,currency_code,account_type)
  values
    (v_ledger_code,'personal_wallet',v_currency,'liability'),
    (v_ledger_code,'sandbox_funding_clearing',v_currency,'asset'),
    (v_ledger_code,'sandbox_incoming_clearing',v_currency,'asset'),
    (v_ledger_code,'sandbox_outgoing_clearing',v_currency,'liability')
  on conflict (ledger_code,account_code,currency_code) do nothing;

  select id into v_wallet_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code='personal_wallet' and currency_code=v_currency for update;
  select id into v_funding_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code='sandbox_funding_clearing' and currency_code=v_currency;
  select id into v_incoming_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code='sandbox_incoming_clearing' and currency_code=v_currency;
  select id into v_outgoing_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code='sandbox_outgoing_clearing' and currency_code=v_currency;

  select * into v_existing from public.pb_ledger_transactions
    where ledger_code=v_ledger_code and idempotency_key='personal-wallet:' || p_idempotency_key for update;
  if found then
    if v_existing.currency_code <> v_currency
       or v_existing.metadata->>'operation' is distinct from p_operation
       or v_existing.metadata->>'amountMinor' is distinct from p_amount_minor::text
       or v_existing.metadata->>'counterparty' is distinct from nullif(trim(coalesce(p_counterparty,'')),'') then
      raise exception 'personal_wallet_idempotency_conflict';
    end if;
    if v_existing.status <> 'posted' then raise exception 'personal_wallet_existing_transaction_not_posted'; end if;
    return jsonb_build_object('transactionId',v_existing.id,'reference',v_existing.external_reference,
      'operation',p_operation,'amountMinor',p_amount_minor::text,'currencyCode',trim(v_existing.currency_code::text),
      'status',v_existing.status,'replayed',true);
  end if;

  if p_operation in ('sandbox_send','sandbox_transfer','sandbox_withdrawal') then
    select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
      into v_balance from public.pb_ledger_entries e
      join public.pb_ledger_transactions t on t.id=e.transaction_id
      where e.account_id=v_wallet_id and t.status='posted';
    if v_balance < p_amount_minor then raise exception 'insufficient_personal_sandbox_balance'; end if;
  end if;

  v_description := case p_operation
    when 'sandbox_topup' then 'Sandbox personal wallet funding'
    when 'sandbox_receive' then 'Sandbox personal money received'
    when 'sandbox_send' then 'Sandbox personal send'
    when 'sandbox_transfer' then 'Sandbox personal bank transfer'
    else 'Sandbox personal withdrawal' end;

  insert into public.pb_ledger_transactions(ledger_code,external_reference,idempotency_key,currency_code,description,metadata)
  values (v_ledger_code,p_reference,'personal-wallet:' || p_idempotency_key,v_currency,v_description,
    jsonb_build_object('environment','sandbox','accountType','personal','operation',p_operation,
      'amountMinor',p_amount_minor::text,'counterparty',nullif(trim(coalesce(p_counterparty,'')),''),
      'note',nullif(trim(coalesce(p_note,'')),'')))
  returning id into v_transaction_id;

  if p_operation='sandbox_topup' then
    insert into public.pb_ledger_entries(transaction_id,account_id,direction,amount_minor)
    values (v_transaction_id,v_funding_id,'debit',p_amount_minor),(v_transaction_id,v_wallet_id,'credit',p_amount_minor);
  elsif p_operation='sandbox_receive' then
    insert into public.pb_ledger_entries(transaction_id,account_id,direction,amount_minor)
    values (v_transaction_id,v_incoming_id,'debit',p_amount_minor),(v_transaction_id,v_wallet_id,'credit',p_amount_minor);
  else
    insert into public.pb_ledger_entries(transaction_id,account_id,direction,amount_minor)
    values (v_transaction_id,v_wallet_id,'debit',p_amount_minor),(v_transaction_id,v_outgoing_id,'credit',p_amount_minor);
  end if;
  perform public.pb_post_ledger_transaction(v_transaction_id);
  return jsonb_build_object('transactionId',v_transaction_id,'reference',p_reference,'operation',p_operation,
    'amountMinor',p_amount_minor::text,'currencyCode',trim(v_currency::text),'status','posted','replayed',false);
end;
$pb$;

revoke all on function public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text) from public;
revoke all on function public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text) from anon;
revoke all on function public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text) from authenticated;
grant execute on function public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text) to service_role;
