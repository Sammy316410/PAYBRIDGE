-- Sandbox-only atomic PAYBRIDGE account-number transfers and linked reversals.
-- No external payment rails or real funds are involved.

create or replace function public.pb_transfer_sandbox_between_accounts(
  p_sender_user_id uuid,
  p_recipient_account_number text,
  p_amount_minor numeric,
  p_currency_code text,
  p_idempotency_key text,
  p_reference text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $pb$
declare
  v_sender_profile record;
  v_recipient_profile record;
  v_sender_ledger text;
  v_recipient_ledger text;
  v_sender_wallet_code text;
  v_recipient_wallet_code text;
  v_currency char(3);
  v_sender_wallet_id uuid;
  v_sender_clearing_id uuid;
  v_recipient_wallet_id uuid;
  v_recipient_clearing_id uuid;
  v_sender_tx uuid;
  v_recipient_tx uuid;
  v_existing public.pb_ledger_transactions;
  v_balance numeric(38,0);
  v_incoming_key text;
  v_incoming_reference text;
begin
  if p_sender_user_id is null then raise exception 'internal_transfer_sender_required'; end if;
  if p_recipient_account_number is null or p_recipient_account_number !~ '^[0-9]{8,20}$' then
    raise exception 'internal_transfer_recipient_account_invalid';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor <> trunc(p_amount_minor)
     or p_amount_minor > 100000000000000 then raise exception 'internal_transfer_amount_invalid'; end if;
  if p_currency_code is null or upper(trim(p_currency_code)) not in ('NGN','USD') then
    raise exception 'internal_transfer_currency_invalid';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{12,100}$' then
    raise exception 'internal_transfer_idempotency_invalid';
  end if;
  if p_reference is null or p_reference !~ '^[A-Za-z0-9_-]{10,120}$' then
    raise exception 'internal_transfer_reference_invalid';
  end if;
  if length(coalesce(p_note,'')) > 160 then raise exception 'internal_transfer_note_too_long'; end if;

  select user_id, account_type, account_number into v_sender_profile
    from public.merchant_profiles where user_id=p_sender_user_id;
  if not found or v_sender_profile.account_type not in ('personal','business') then
    raise exception 'internal_transfer_sender_account_required';
  end if;
  select user_id, account_type, account_number into v_recipient_profile
    from public.merchant_profiles where account_number=trim(p_recipient_account_number);
  if not found then raise exception 'internal_transfer_recipient_not_found'; end if;
  if v_recipient_profile.user_id=p_sender_user_id then raise exception 'internal_transfer_self_not_allowed'; end if;
  if v_recipient_profile.account_type not in ('personal','business') then
    raise exception 'internal_transfer_recipient_account_invalid';
  end if;

  v_currency := upper(trim(p_currency_code))::char(3);
  v_sender_ledger := case when v_sender_profile.account_type='personal'
    then 'personal:'||p_sender_user_id::text else 'merchant:'||p_sender_user_id::text end;
  v_recipient_ledger := case when v_recipient_profile.account_type='personal'
    then 'personal:'||v_recipient_profile.user_id::text else 'merchant:'||v_recipient_profile.user_id::text end;
  v_sender_wallet_code := case when v_sender_profile.account_type='personal' then 'personal_wallet' else 'merchant_payable' end;
  v_recipient_wallet_code := case when v_recipient_profile.account_type='personal' then 'personal_wallet' else 'merchant_payable' end;

  insert into public.pb_ledger_accounts(ledger_code,account_code,currency_code,account_type)
  values
    (v_sender_ledger,v_sender_wallet_code,v_currency,'liability'),
    (v_sender_ledger,'sandbox_outgoing_clearing',v_currency,'liability'),
    (v_recipient_ledger,v_recipient_wallet_code,v_currency,'liability'),
    (v_recipient_ledger,'sandbox_incoming_clearing',v_currency,'asset')
  on conflict (ledger_code,account_code,currency_code) do nothing;

  select id into v_sender_wallet_id from public.pb_ledger_accounts
    where ledger_code=v_sender_ledger and account_code=v_sender_wallet_code and currency_code=v_currency;
  select id into v_sender_clearing_id from public.pb_ledger_accounts
    where ledger_code=v_sender_ledger and account_code='sandbox_outgoing_clearing' and currency_code=v_currency;
  select id into v_recipient_wallet_id from public.pb_ledger_accounts
    where ledger_code=v_recipient_ledger and account_code=v_recipient_wallet_code and currency_code=v_currency;
  select id into v_recipient_clearing_id from public.pb_ledger_accounts
    where ledger_code=v_recipient_ledger and account_code='sandbox_incoming_clearing' and currency_code=v_currency;

  -- Stable lock order serializes both wallets and avoids sender/recipient deadlocks.
  perform id from public.pb_ledger_accounts
    where id in (v_sender_wallet_id,v_recipient_wallet_id)
    order by id for update;

  select * into v_existing from public.pb_ledger_transactions
    where ledger_code=v_sender_ledger and idempotency_key='internal-transfer:'||p_idempotency_key for update;
  if found then
    if v_existing.currency_code<>v_currency
       or v_existing.metadata->>'operation' is distinct from 'sandbox_internal_transfer'
       or v_existing.metadata->>'amountMinor' is distinct from p_amount_minor::text
       or v_existing.metadata->>'recipientUserId' is distinct from v_recipient_profile.user_id::text then
      raise exception 'internal_transfer_idempotency_conflict';
    end if;
    if v_existing.status<>'posted' then raise exception 'internal_transfer_existing_not_posted'; end if;
    return jsonb_build_object('transactionId',v_existing.id,'reference',v_existing.external_reference,
      'recipientAccountNumber',v_recipient_profile.account_number,'amountMinor',p_amount_minor::text,
      'currencyCode',trim(v_currency::text),'status','posted','replayed',true);
  end if;

  select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
    into v_balance from public.pb_ledger_entries e
    join public.pb_ledger_transactions t on t.id=e.transaction_id
    where e.account_id=v_sender_wallet_id and t.status='posted';
  if v_balance<p_amount_minor then raise exception 'insufficient_personal_sandbox_balance'; end if;

  v_incoming_key := 'incoming-transfer:'||p_sender_user_id::text||':'||p_idempotency_key;
  v_incoming_reference := 'PBR-'||substr(encode(public.digest((p_sender_user_id::text||'|'||p_idempotency_key),'sha256'),'hex'),1,40);

  insert into public.pb_ledger_transactions(ledger_code,external_reference,idempotency_key,currency_code,description,metadata)
  values(v_sender_ledger,p_reference,'internal-transfer:'||p_idempotency_key,v_currency,
    'Sandbox PAYBRIDGE transfer sent',
    jsonb_build_object('environment','sandbox','accountType',v_sender_profile.account_type,
      'operation','sandbox_internal_transfer','amountMinor',p_amount_minor::text,
      'recipientUserId',v_recipient_profile.user_id::text,'recipientAccountNumber',v_recipient_profile.account_number,
      'note',nullif(trim(coalesce(p_note,'')),'')))
  returning id into v_sender_tx;

  insert into public.pb_ledger_transactions(ledger_code,external_reference,idempotency_key,currency_code,description,metadata)
  values(v_recipient_ledger,v_incoming_reference,v_incoming_key,v_currency,
    'Sandbox PAYBRIDGE transfer received',
    jsonb_build_object('environment','sandbox','accountType',v_recipient_profile.account_type,
      'operation','sandbox_receive','amountMinor',p_amount_minor::text,
      'counterpartyAccountNumber',v_sender_profile.account_number,
      'counterpartyUserId',p_sender_user_id::text,'note',nullif(trim(coalesce(p_note,'')),'')))
  returning id into v_recipient_tx;

  insert into public.pb_ledger_entries(transaction_id,account_id,direction,amount_minor)
  values (v_sender_tx,v_sender_wallet_id,'debit',p_amount_minor),
         (v_sender_tx,v_sender_clearing_id,'credit',p_amount_minor),
         (v_recipient_tx,v_recipient_clearing_id,'debit',p_amount_minor),
         (v_recipient_tx,v_recipient_wallet_id,'credit',p_amount_minor);

  perform public.pb_post_ledger_transaction(v_sender_tx);
  perform public.pb_post_ledger_transaction(v_recipient_tx);

  return jsonb_build_object('transactionId',v_sender_tx,'recipientTransactionId',v_recipient_tx,
    'reference',p_reference,'recipientAccountNumber',v_recipient_profile.account_number,
    'amountMinor',p_amount_minor::text,'currencyCode',trim(v_currency::text),'status','posted','replayed',false);
end;
$pb$;

create or replace function public.pb_reverse_sandbox_wallet_debit(
  p_user_id uuid,
  p_account_type text,
  p_original_reference text,
  p_idempotency_key text,
  p_reversal_reference text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $pb$
declare
  v_ledger_code text;
  v_wallet_code text;
  v_original public.pb_ledger_transactions;
  v_existing public.pb_ledger_transactions;
  v_wallet_id uuid;
  v_outgoing_id uuid;
  v_reversal_id uuid;
  v_amount numeric(38,0);
begin
  if p_user_id is null or p_account_type not in ('personal','business') then
    raise exception 'sandbox_reversal_account_required';
  end if;
  if p_original_reference is null or p_original_reference !~ '^[A-Za-z0-9_-]{10,120}$' then
    raise exception 'sandbox_reversal_original_reference_invalid';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{12,100}$' then
    raise exception 'sandbox_reversal_idempotency_invalid';
  end if;
  if p_reversal_reference is null or p_reversal_reference !~ '^[A-Za-z0-9_-]{10,120}$' then
    raise exception 'sandbox_reversal_reference_invalid';
  end if;
  if length(coalesce(p_note,''))>160 then raise exception 'sandbox_reversal_note_too_long'; end if;
  if not exists(select 1 from public.merchant_profiles where user_id=p_user_id and account_type=p_account_type) then
    raise exception 'sandbox_reversal_account_required';
  end if;

  v_ledger_code := case when p_account_type='personal' then 'personal:'||p_user_id::text else 'merchant:'||p_user_id::text end;
  v_wallet_code := case when p_account_type='personal' then 'personal_wallet' else 'merchant_payable' end;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_ledger_code||'|'||p_original_reference,0));

  select * into v_existing from public.pb_ledger_transactions
    where ledger_code=v_ledger_code and idempotency_key='sandbox-reversal:'||p_idempotency_key for update;
  if found then
    if v_existing.metadata->>'operation' is distinct from 'sandbox_reversal'
       or v_existing.metadata->>'originalReference' is distinct from p_original_reference then
      raise exception 'sandbox_reversal_idempotency_conflict';
    end if;
    if v_existing.status<>'posted' then raise exception 'sandbox_reversal_existing_not_posted'; end if;
    return jsonb_build_object('transactionId',v_existing.id,'reference',v_existing.external_reference,
      'operation','sandbox_reversal','amountMinor',v_existing.metadata->>'amountMinor',
      'status','posted','replayed',true);
  end if;

  select * into v_original from public.pb_ledger_transactions
    where ledger_code=v_ledger_code and external_reference=p_original_reference for update;
  if not found or v_original.status<>'posted' or v_original.metadata->>'operation' not in ('sandbox_send') then
    raise exception 'sandbox_reversal_original_debit_not_found';
  end if;
  v_amount := nullif(v_original.metadata->>'amountMinor','')::numeric;
  if v_amount is null or v_amount<=0 then raise exception 'sandbox_reversal_original_amount_invalid'; end if;

  insert into public.pb_ledger_accounts(ledger_code,account_code,currency_code,account_type)
  values (v_ledger_code,'sandbox_outgoing_clearing',v_original.currency_code,
      case when p_account_type='personal' then 'liability' else 'liability' end)
  on conflict (ledger_code,account_code,currency_code) do nothing;
  select id into v_wallet_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code=v_wallet_code and currency_code=v_original.currency_code for update;
  if not found then raise exception 'sandbox_reversal_wallet_account_not_found'; end if;
  select id into v_outgoing_id from public.pb_ledger_accounts
    where ledger_code=v_ledger_code and account_code='sandbox_outgoing_clearing' and currency_code=v_original.currency_code for update;
  if not found then raise exception 'sandbox_reversal_clearing_account_not_found'; end if;

  if exists(select 1 from public.pb_ledger_entries where transaction_id=v_original.id
      and account_id=v_wallet_id and direction='debit' and amount_minor=v_amount) is false then
    raise exception 'sandbox_reversal_original_wallet_debit_missing';
  end if;
  if exists(select 1 from public.pb_ledger_transactions
      where ledger_code=v_ledger_code and metadata->>'operation'='sandbox_reversal'
        and metadata->>'originalTransactionId'=v_original.id::text and status='posted') then
    raise exception 'sandbox_reversal_already_posted';
  end if;

  insert into public.pb_ledger_transactions(ledger_code,external_reference,idempotency_key,currency_code,description,metadata)
  values(v_ledger_code,p_reversal_reference,'sandbox-reversal:'||p_idempotency_key,
    v_original.currency_code,'Sandbox transfer reversal',
    jsonb_build_object('environment','sandbox','accountType',p_account_type,'operation','sandbox_reversal',
      'amountMinor',v_amount::text,'originalTransactionId',v_original.id::text,
      'originalReference',p_original_reference,'note',nullif(trim(coalesce(p_note,'')),'')))
  returning id into v_reversal_id;

  insert into public.pb_ledger_entries(transaction_id,account_id,direction,amount_minor)
  values(v_reversal_id,v_outgoing_id,'debit',v_amount),(v_reversal_id,v_wallet_id,'credit',v_amount);
  perform public.pb_post_ledger_transaction(v_reversal_id);

  return jsonb_build_object('transactionId',v_reversal_id,'reference',p_reversal_reference,
    'operation','sandbox_reversal','amountMinor',v_amount::text,'status','posted','replayed',false);
end;
$pb$;

revoke all on function public.pb_transfer_sandbox_between_accounts(uuid,text,numeric,text,text,text,text) from public,anon,authenticated;
grant execute on function public.pb_transfer_sandbox_between_accounts(uuid,text,numeric,text,text,text,text) to service_role;
revoke all on function public.pb_reverse_sandbox_wallet_debit(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.pb_reverse_sandbox_wallet_debit(uuid,text,text,text,text,text) to service_role;
