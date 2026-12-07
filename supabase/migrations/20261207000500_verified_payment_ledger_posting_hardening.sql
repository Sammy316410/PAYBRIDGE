-- Reapply the hardened definition of pb_post_verified_payment.
-- This migration intentionally repeats the full function body so fresh installs and
-- already-running environments use the same validated implementation.
-- PAYBRIDGE Phase 6: atomically post a balanced ledger journal for a verified provider payment.
create or replace function public.pb_post_verified_payment(
  p_intent_id uuid,
  p_provider_transaction_id text,
  p_provider_reference text,
  p_provider_currency text,
  p_provider_amount_minor numeric
)
returns uuid language plpgsql security definer set search_path = ''
as $pb$
declare
  v_intent public.pb_payment_intents;
  v_ledger_code text;
  v_clearing_account_id uuid;
  v_payable_account_id uuid;
  v_ledger_transaction_id uuid;
  v_ledger_transaction public.pb_ledger_transactions;
  v_entry_count integer;
  v_debits numeric(38,0);
  v_credits numeric(38,0);
begin
  if nullif(trim(p_provider_transaction_id), '') is null then raise exception 'provider_transaction_id_required'; end if;
  if nullif(trim(p_provider_reference), '') is null then raise exception 'provider_reference_required'; end if;
  if nullif(trim(p_provider_currency), '') is null then raise exception 'provider_currency_required'; end if;
  if p_provider_amount_minor is null or p_provider_amount_minor <= 0
     or p_provider_amount_minor <> trunc(p_provider_amount_minor) then
    raise exception 'provider_amount_must_be_positive_integer_minor_units';
  end if;

  select * into v_intent from public.pb_payment_intents where id = p_intent_id for update;
  if not found then raise exception 'payment_intent_not_found'; end if;
  if v_intent.provider_code <> 'paystack' then raise exception 'unsupported_provider'; end if;
  if v_intent.currency_code is null then raise exception 'fiat_currency_required'; end if;
  if v_intent.reference <> p_provider_reference then raise exception 'provider_reference_mismatch'; end if;
  if upper(v_intent.currency_code::text) <> upper(trim(p_provider_currency)) then raise exception 'provider_currency_mismatch'; end if;
  if v_intent.amount_minor <> p_provider_amount_minor then raise exception 'provider_amount_mismatch'; end if;
  if v_intent.status in ('failed','expired','cancelled') then raise exception 'terminal_payment_intent_cannot_be_posted'; end if;

  if v_intent.status in ('paid','reconciled') and v_intent.ledger_transaction_id is not null then
    if v_intent.provider_transaction_id is distinct from p_provider_transaction_id then raise exception 'provider_transaction_id_conflict'; end if;
    return v_intent.ledger_transaction_id;
  end if;

  v_ledger_code := 'merchant:' || v_intent.merchant_id::text;
  insert into public.pb_ledger_accounts(ledger_code, account_code, currency_code, account_type)
  values
    (v_ledger_code, 'provider_clearing', v_intent.currency_code, 'asset'),
    (v_ledger_code, 'merchant_payable', v_intent.currency_code, 'liability')
  on conflict (ledger_code, account_code, currency_code) do nothing;

  select id into v_clearing_account_id from public.pb_ledger_accounts
    where ledger_code = v_ledger_code and account_code = 'provider_clearing' and currency_code = v_intent.currency_code;
  select id into v_payable_account_id from public.pb_ledger_accounts
    where ledger_code = v_ledger_code and account_code = 'merchant_payable' and currency_code = v_intent.currency_code;

  insert into public.pb_ledger_transactions(
    ledger_code, external_reference, idempotency_key, currency_code, description, metadata
  ) values (
    v_ledger_code, v_intent.reference, 'paystack:' || p_provider_transaction_id,
    v_intent.currency_code, 'Verified Paystack sandbox payment',
    jsonb_build_object('paymentIntentId', v_intent.id, 'provider', 'paystack',
      'providerTransactionId', p_provider_transaction_id, 'environment', 'sandbox')
  )
  on conflict (ledger_code, external_reference) do nothing
  returning id into v_ledger_transaction_id;

  if v_ledger_transaction_id is null then
    select * into v_ledger_transaction from public.pb_ledger_transactions
      where ledger_code = v_ledger_code and external_reference = v_intent.reference for update;
    if not found then raise exception 'ledger_transaction_conflict'; end if;
    if v_ledger_transaction.currency_code <> v_intent.currency_code then raise exception 'ledger_currency_conflict'; end if;
    if v_ledger_transaction.idempotency_key <> ('paystack:' || p_provider_transaction_id) then raise exception 'ledger_idempotency_conflict'; end if;
    v_ledger_transaction_id := v_ledger_transaction.id;
  end if;

  select count(*),
    coalesce(sum(amount_minor) filter (where direction = 'debit'), 0),
    coalesce(sum(amount_minor) filter (where direction = 'credit'), 0)
  into v_entry_count, v_debits, v_credits
  from public.pb_ledger_entries where transaction_id = v_ledger_transaction_id;

  if v_entry_count = 0 then
    insert into public.pb_ledger_entries(transaction_id, account_id, direction, amount_minor)
    values
      (v_ledger_transaction_id, v_clearing_account_id, 'debit', v_intent.amount_minor),
      (v_ledger_transaction_id, v_payable_account_id, 'credit', v_intent.amount_minor);
  elsif v_entry_count < 2 or v_debits <> v_credits or v_debits <> v_intent.amount_minor then
    raise exception 'existing_ledger_entries_do_not_match_verified_payment';
  end if;

  perform public.pb_post_ledger_transaction(v_ledger_transaction_id);
  update public.pb_payment_intents
  set status = 'paid',
      provider_transaction_id = p_provider_transaction_id,
      provider_reference = p_provider_reference,
      ledger_transaction_id = v_ledger_transaction_id,
      metadata = metadata || jsonb_build_object('ledgerPosting', jsonb_build_object(
        'ledgerTransactionId', v_ledger_transaction_id, 'provider', 'paystack',
        'environment', 'sandbox', 'postedAt', now()
      ))
  where id = p_intent_id;
  return v_ledger_transaction_id;
end;
$pb$;

revoke all on function public.pb_post_verified_payment(uuid,text,text,text,numeric) from public, anon, authenticated;
grant execute on function public.pb_post_verified_payment(uuid,text,text,text,numeric) to service_role;
