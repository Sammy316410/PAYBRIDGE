-- PAYBRIDGE verified Paystack payment posting regression tests.
-- Run only against the isolated local Supabase database via supabase test db.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '71000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'pb-ledger-posting-test@example.test', '',
  now(), '{}'::jsonb, '{}'::jsonb, now(), now()
);

insert into public.pb_payment_intents (
  id, merchant_id, reference, idempotency_key, request_hash,
  amount_decimal, amount_minor, currency_code, rail_type, provider_code,
  status, metadata
) values (
  '72000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'PB-LEDGER-POSTING-TEST-001',
  'pb-ledger-posting-test-idempotency',
  repeat('a', 64),
  125, 12500, 'NGN', 'provider_defined', 'paystack',
  'pending', '{"environment":"sandbox"}'::jsonb
);

create temporary table pb_test_posting_result as
select public.pb_post_verified_payment(
  '72000000-0000-4000-8000-000000000001'::uuid,
  'test-provider-transaction-001',
  'PB-LEDGER-POSTING-TEST-001',
  'NGN',
  12500
) as ledger_id;

select ok(
  (select ledger_id is not null from pb_test_posting_result),
  'verified payment returns a ledger transaction id'
);

select is(
  (select status from public.pb_payment_intents where id='72000000-0000-4000-8000-000000000001'),
  'paid',
  'verified payment intent becomes paid'
);

select is(
  (select ledger_transaction_id from public.pb_payment_intents where id='72000000-0000-4000-8000-000000000001'),
  (select ledger_id from pb_test_posting_result),
  'payment intent links to the posted journal'
);

select is(
  (select status from public.pb_ledger_transactions where id=(select ledger_id from pb_test_posting_result)),
  'posted',
  'verified payment journal is posted'
);

select is(
  (select count(*)::integer from public.pb_ledger_entries where transaction_id=(select ledger_id from pb_test_posting_result)),
  2,
  'verified payment creates exactly two ledger entries'
);

select is(
  (select coalesce(sum(amount_minor),0) from public.pb_ledger_entries
   where transaction_id=(select ledger_id from pb_test_posting_result) and direction='debit'),
  12500::numeric,
  'verified payment debit equals the provider amount'
);

select is(
  (select coalesce(sum(amount_minor),0) from public.pb_ledger_entries
   where transaction_id=(select ledger_id from pb_test_posting_result) and direction='credit'),
  12500::numeric,
  'verified payment credit equals the provider amount'
);

select is(
  public.pb_post_verified_payment(
    '72000000-0000-4000-8000-000000000001'::uuid,
    'test-provider-transaction-001',
    'PB-LEDGER-POSTING-TEST-001',
    'NGN',
    12500
  ),
  (select ledger_id from pb_test_posting_result),
  'replaying the same verified payment returns the original journal'
);

select is(
  (select count(*)::integer from public.pb_ledger_transactions
   where external_reference='PB-LEDGER-POSTING-TEST-001'),
  1,
  'replaying a verified payment does not create another journal'
);

select is(
  (select count(*)::integer from public.pb_ledger_entries
   where transaction_id=(select ledger_id from pb_test_posting_result)),
  2,
  'replaying a verified payment does not duplicate ledger entries'
);

select is(
  (select provider_transaction_id from public.pb_payment_intents
   where id='72000000-0000-4000-8000-000000000001'),
  'test-provider-transaction-001',
  'provider transaction identifier is persisted'
);

update public.pb_payment_intents
set metadata = coalesce(metadata, '{}'::jsonb) || '{"refundReview":{"source":"pgtap-test"}}'::jsonb
where id='72000000-0000-4000-8000-000000000001';

select throws_ok(
  $test$update public.pb_payment_intents set status='paid' where id='72000000-0000-4000-8000-000000000001'$test$,
  'P0001',
  'refund_review_blocks_automatic_reposting',
  'refund-reviewed payment intents cannot be reposted as paid'
);

select throws_ok(
  $test$select public.pb_post_verified_payment(
    '72000000-0000-4000-8000-000000000001'::uuid,
    'test-provider-transaction-001',
    'PB-LEDGER-POSTING-TEST-001',
    'NGN',
    12501
  )$test$,
  'P0001',
  'provider_amount_mismatch',
  'provider amount mismatch is rejected'
);

select * from finish();
rollback;
