-- Sandbox business wallet posting regression tests.
-- Run only against the isolated local Supabase database via supabase test db.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '73000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'pb-sandbox-wallet-test@example.test', '',
  now(), '{}'::jsonb, '{}'::jsonb, now(), now()
);

insert into public.merchant_profiles (user_id,business_name,contact_email,account_type,account_number)
values (
  '73000000-0000-4000-8000-000000000001',
  'Sandbox wallet test','pb-sandbox-wallet-test@example.test','business','PB-BIZ-0000000730'
);

select ok(
  to_regprocedure('public.pb_post_sandbox_wallet_operation(uuid,text,numeric,text,text,text,text,text)') is not null,
  'sandbox wallet posting function exists'
);
select ok(
  has_function_privilege('service_role','public.pb_post_sandbox_wallet_operation(uuid,text,numeric,text,text,text,text,text)','EXECUTE'),
  'only the server service role can execute the posting function'
);
select ok(
  not has_function_privilege('authenticated','public.pb_post_sandbox_wallet_operation(uuid,text,numeric,text,text,text,text,text)','EXECUTE'),
  'authenticated clients cannot call the privileged posting function directly'
);

create temporary table pb_sandbox_topup as
select public.pb_post_sandbox_wallet_operation(
  '73000000-0000-4000-8000-000000000001',
  'sandbox_topup',50000,'NGN','sandbox_wallet_topup_001',
  'PBSBXTOPUP000001',null,'test top-up'
) as result;

select is(
  (select result->>'status' from pb_sandbox_topup),
  'posted',
  'sandbox funding is posted immediately to the ledger'
);
select is(
  (select count(*)::integer from public.pb_ledger_entries
   where transaction_id=(select (result->>'transactionId')::uuid from pb_sandbox_topup)),
  2,
  'sandbox funding creates exactly two journal entries'
);
select is(
  (select sum(e.amount_minor) from public.pb_ledger_entries e
   join public.pb_ledger_accounts a on a.id=e.account_id
   where e.transaction_id=(select (result->>'transactionId')::uuid from pb_sandbox_topup)
     and a.account_code='merchant_payable' and e.direction='credit'),
  50000::numeric,
  'sandbox funding credits merchant payable in minor units'
);

create temporary table pb_sandbox_send as
select public.pb_post_sandbox_wallet_operation(
  '73000000-0000-4000-8000-000000000001',
  'sandbox_send',12500,'NGN','sandbox_wallet_send_001',
  'PBSBXSEND0000001','Demo supplier','sample send'
) as result;

select is(
  (select result->>'status' from pb_sandbox_send),
  'posted',
  'sandbox send posts successfully'
);

create temporary table pb_sandbox_withdrawal as
select public.pb_post_sandbox_wallet_operation(
  '73000000-0000-4000-8000-000000000001',
  'sandbox_withdrawal',5000,'NGN','sandbox_wallet_withdraw_001',
  'PBSBXWITHDRAW001','Demo destination','sample withdrawal'
) as result;

select is(
  (select result->>'status' from pb_sandbox_withdrawal),
  'posted',
  'sandbox withdrawal posts successfully'
);
select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e
   join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='merchant:73000000-0000-4000-8000-000000000001'
     and a.account_code='merchant_payable' and t.status='posted'),
  32500::numeric,
  'available balance reflects top-up less send and withdrawal'
);

select throws_ok(
  $test$select public.pb_post_sandbox_wallet_operation(
    '73000000-0000-4000-8000-000000000001',
    'sandbox_withdrawal',40000,'NGN','sandbox_wallet_withdraw_002',
    'PBSBXWITHDRAW002','Demo destination',null
  )$test$,
  'P0001',
  'insufficient_sandbox_balance',
  'insufficient available balance is rejected atomically'
);

select is(
  (select public.pb_post_sandbox_wallet_operation(
    '73000000-0000-4000-8000-000000000001',
    'sandbox_topup',50000,'NGN','sandbox_wallet_topup_001',
    'PBSBXTOPUP000001',null,'test top-up'
  )->>'transactionId'),
  (select result->>'transactionId' from pb_sandbox_topup),
  'retrying the same idempotency key returns the original journal'
);
select is(
  (select count(*)::integer from public.pb_ledger_transactions
   where ledger_code='merchant:73000000-0000-4000-8000-000000000001'),
  3,
  'idempotent retries do not create duplicate journals'
);

select * from finish();
rollback;
