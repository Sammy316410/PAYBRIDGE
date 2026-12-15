-- Internal PAYBRIDGE account-number transfer regression tests.
-- Runs only against the disposable local Supabase database.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
  ('74000000-0000-4000-8000-000000000001','authenticated','authenticated','pb-internal-sender@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('74000000-0000-4000-8000-000000000002','authenticated','authenticated','pb-internal-recipient@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.merchant_profiles(user_id,business_name,contact_email,account_type)
values
  ('74000000-0000-4000-8000-000000000001','Internal sender','pb-internal-sender@example.test','personal'),
  ('74000000-0000-4000-8000-000000000002','Internal recipient','pb-internal-recipient@example.test','business');

create temporary table pb_internal_test_accounts as
select user_id,account_type,account_number from public.merchant_profiles
where user_id in ('74000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000002');

select ok(to_regprocedure('public.pb_transfer_sandbox_between_accounts(uuid,text,numeric,text,text,text,text)') is not null,'sandbox internal transfer function exists');
select ok(has_function_privilege('service_role','public.pb_transfer_sandbox_between_accounts(uuid,text,numeric,text,text,text,text)','EXECUTE'),'only service role can execute the internal transfer function');
select ok(not has_function_privilege('authenticated','public.pb_transfer_sandbox_between_accounts(uuid,text,numeric,text,text,text,text)','EXECUTE'),'authenticated clients cannot call the privileged transfer function directly');
select ok((select account_number ~ '^PB-PER-[0-9]{10}$' from pb_internal_test_accounts where account_type='personal'),'personal account has the canonical PB-PER identifier');
select ok((select account_number ~ '^PB-BIZ-[0-9]{10}$' from pb_internal_test_accounts where account_type='business'),'business account has the canonical PB-BIZ identifier');

create temporary table pb_internal_sender_topup as
select public.pb_post_sandbox_personal_wallet_operation(
  '74000000-0000-4000-8000-000000000001','sandbox_topup',50000,'NGN',
  'pb_internal_topup_001','PBINTTOPUP000001','Sandbox funding','Internal transfer test'
) as result;
select is((select result->>'status' from pb_internal_sender_topup),'posted','sender receives sandbox test balance');

create temporary table pb_internal_transfer as
select public.pb_transfer_sandbox_between_accounts(
  '74000000-0000-4000-8000-000000000001',
  (select account_number from pb_internal_test_accounts where account_type='business'),
  12000,'NGN','pb_internal_transfer_001','PBINTERNALTRANSFER0001','Regression test'
) as result;
select is((select result->>'status' from pb_internal_transfer),'posted','prefixed business account number is accepted');
select is((select result->>'recipientAccountNumber' from pb_internal_transfer),(select account_number from pb_internal_test_accounts where account_type='business'),'transfer response identifies the canonical recipient account');

select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='personal:74000000-0000-4000-8000-000000000001'
     and a.account_code='personal_wallet' and a.currency_code='NGN' and t.status='posted'),
  38000::numeric,'sender balance is debited exactly once'
);
select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='merchant:74000000-0000-4000-8000-000000000002'
     and a.account_code='merchant_payable' and a.currency_code='NGN' and t.status='posted'),
  12000::numeric,'recipient business balance is credited atomically'
);

select is(
  (select public.pb_transfer_sandbox_between_accounts(
    '74000000-0000-4000-8000-000000000001',
    (select account_number from pb_internal_test_accounts where account_type='business'),
    12000,'NGN','pb_internal_transfer_001','PBINTERNALTRANSFER0001','Regression test'
  )->>'transactionId'),
  (select result->>'transactionId' from pb_internal_transfer),
  'retry with the same idempotency key returns the original transfer'
);
select is((select count(*)::integer from public.pb_ledger_transactions where ledger_code='personal:74000000-0000-4000-8000-000000000001'),2,'retry does not create a duplicate sender journal');

select throws_ok(
  $test$select public.pb_transfer_sandbox_between_accounts(
    '74000000-0000-4000-8000-000000000001',
    (select account_number from pb_internal_test_accounts where account_type='personal'),
    1000,'NGN','pb_internal_self_transfer_01','PBINTERNALSELF0001',null
  )$test$,'P0001','internal_transfer_self_not_allowed','self-transfer is rejected'
);
select throws_ok(
  $test$select public.pb_transfer_sandbox_between_accounts(
    '74000000-0000-4000-8000-000000000001',
    '1234567890',1000,'NGN','pb_internal_bad_account_01','PBINTERNALBAD0001',null
  )$test$,'P0001','internal_transfer_recipient_account_invalid','numeric-only legacy account IDs are rejected'
);
create temporary table pb_internal_business_topup as
select public.pb_post_sandbox_wallet_operation(
  '74000000-0000-4000-8000-000000000002','sandbox_topup',30000,'NGN',
  'pb_internal_business_topup_001','PBINTBIZTOPUP0001',null,'Business transfer test'
) as result;
select is((select result->>'status' from pb_internal_business_topup),'posted','business sender receives sandbox test balance');

create temporary table pb_internal_reverse_transfer as
select public.pb_transfer_sandbox_between_accounts(
  '74000000-0000-4000-8000-000000000002',
  (select account_number from pb_internal_test_accounts where account_type='personal'),
  5000,'NGN','pb_internal_business_to_personal_001','PBINTERNALBIZTRANSFER0001','Reverse direction test'
) as result;
select is((select result->>'status' from pb_internal_reverse_transfer),'posted','business-to-personal transfer is accepted');
select is((select result->>'recipientAccountNumber' from pb_internal_reverse_transfer),(select account_number from pb_internal_test_accounts where account_type='personal'),'business transfer resolves the canonical Personal account ID');
select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='merchant:74000000-0000-4000-8000-000000000002'
     and a.account_code='merchant_payable' and a.currency_code='NGN' and t.status='posted'),
  25000::numeric,'business sender balance is debited exactly once'
);
select is(
  (select coalesce(sum(case when e.direction='credit' then e.amount_minor else -e.amount_minor end),0)
   from public.pb_ledger_entries e join public.pb_ledger_transactions t on t.id=e.transaction_id
   join public.pb_ledger_accounts a on a.id=e.account_id
   where a.ledger_code='personal:74000000-0000-4000-8000-000000000001'
     and a.account_code='personal_wallet' and a.currency_code='NGN' and t.status='posted'),
  43000::numeric,'Personal recipient balance receives the Business transfer'
);

select throws_ok(
  $test$select public.pb_transfer_sandbox_between_accounts(
    '74000000-0000-4000-8000-000000000001',
    (select account_number from pb_internal_test_accounts where account_type='business'),
    40000,'NGN','pb_internal_insufficient_01','PBINTERNALINSUFF001',null
  )$test$,'P0001','insufficient_personal_sandbox_balance','insufficient funds are rejected without posting'
);

select * from finish();
rollback;
