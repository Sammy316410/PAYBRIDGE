-- Personal sandbox wallet ledger regression tests.
-- Run only against the isolated local Supabase database.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values (
  '73000000-0000-4000-8000-000000000002',
  'authenticated','authenticated','pb-personal-wallet-test@example.test','',
  now(),'{}'::jsonb,'{}'::jsonb,now(),now()
);
insert into public.merchant_profiles(user_id,business_name,contact_email,account_type)
values ('73000000-0000-4000-8000-000000000002','Personal wallet test','pb-personal-wallet-test@example.test','personal');

select ok(
  to_regprocedure('public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text)') is not null,
  'personal wallet posting function exists'
);
select ok(
  has_function_privilege('service_role','public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text)','EXECUTE'),
  'only service role can execute privileged posting function'
);
select ok(
  not has_function_privilege('authenticated','public.pb_post_sandbox_personal_wallet_operation(uuid,text,numeric,text,text,text,text,text)','EXECUTE'),
  'authenticated clients cannot call privileged posting function'
);

create temporary table personal_topup as
select public.pb_post_sandbox_personal_wallet_operation(
  '73000000-0000-4000-8000-000000000002','sandbox_topup',1000000,'NGN',
  'personal_wallet_topup_001','PBPERSONALTOPUP001','UBA · demo bank funding','Test funding'
) as result;
select is((select result->>'status' from personal_topup),'posted','sandbox bank/card funding posts');
select is(
  (select count(*)::integer from public.pb_ledger_entries
   where transaction_id=(select (result->>'transactionId')::uuid from personal_topup)),
  2,'top-up creates two balanced journal entries'
);
select is(
  (select sum(e.amount_minor) from public.pb_ledger_entries e
   join public.pb_ledger_accounts a on a.id=e.account_id
   where e.transaction_id=(select (result->>'transactionId')::uuid from personal_topup)
     and a.account_code='personal_wallet' and e.direction='credit'),
  1000000::numeric,'top-up credits personal wallet in minor units'
);

create temporary table personal_receive as
select public.pb_post_sandbox_personal_wallet_operation(
  '73000000-0000-4000-8000-000000000002','sandbox_receive',200000,'NGN',
  'personal_wallet_receive_01','PBPERSONALRECEIVE01','Demo sender','Incoming sample'
) as result;
select is((select result->>'status' from personal_receive),'posted','incoming personal money posts');

create temporary table personal_send as
select public.pb_post_sandbox_personal_wallet_operation(
  '73000000-0000-4000-8000-000000000002','sandbox_send',300000,'NGN',
  'personal_wallet_send_001','PBPERSONALSEND0001','Demo PAYBRIDGE recipient','Send sample'
) as result;
select is((select result->>'status' from personal_send),'posted','personal send posts');

create temporary table personal_transfer as
select public.pb_post_sandbox_personal_wallet_operation(
  '73000000-0000-4000-8000-000000000002','sandbox_transfer',100000,'NGN',
  'personal_wallet_transfer_01','PBPERSONALTRANSFER01','UBA · Demo recipient','Transfer sample'
) as result;
select is((select result->>'status' from personal_transfer),'posted','personal bank transfer simulation posts');

create temporary table personal_withdrawal as
select public.pb_post_sandbox_personal_wallet_operation(
  '73000000-0000-4000-8000-000000000002','sandbox_withdrawal',100000,'NGN',
  'personal_wallet_withdraw_1','PBPERSONALWITHDRAW01','Demo withdrawal destination','Withdrawal sample'
) as result;
select is((select result->>'status' from personal_withdrawal),'posted','personal withdrawal simulation posts');

select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e
   join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='personal:73000000-0000-4000-8000-000000000002'
     and a.account_code='personal_wallet' and t.status='posted'),
  700000::numeric,'available balance equals top-up plus received less outgoing operations'
);

select throws_ok(
  $test$select public.pb_post_sandbox_personal_wallet_operation(
    '73000000-0000-4000-8000-000000000002','sandbox_withdrawal',900000,'NGN',
    'personal_wallet_withdraw_2','PBPERSONALWITHDRAW02','Demo destination',null
  )$test$,
  'P0001','insufficient_personal_sandbox_balance',
  'insufficient personal sandbox balance is rejected'
);

select is(
  (select public.pb_post_sandbox_personal_wallet_operation(
    '73000000-0000-4000-8000-000000000002','sandbox_topup',1000000,'NGN',
    'personal_wallet_topup_001','PBPERSONALTOPUP001','UBA · demo bank funding','Test funding'
  )->>'transactionId'),
  (select result->>'transactionId' from personal_topup),
  'retry with same idempotency key returns original transaction'
);
select is(
  (select count(*)::integer from public.pb_ledger_transactions
   where ledger_code='personal:73000000-0000-4000-8000-000000000002'),
  5,'idempotent retry does not create duplicate transaction'
);

select * from finish();
rollback;
