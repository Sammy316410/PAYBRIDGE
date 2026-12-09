begin;
select plan(7);

select has_column('public','merchant_profiles','account_type','merchant profiles store a canonical account type');
select has_column('public','merchant_profiles','account_number','merchant profiles store a persistent account number');
select has_trigger('public','merchant_profiles','merchant_profiles_guard_identity','account identity is guarded by a database trigger');

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('70000000-0000-4000-8000-000000000001','authenticated','authenticated','pb-personal-test@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('70000000-0000-4000-8000-000000000002','authenticated','authenticated','pb-business-test@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.merchant_profiles (user_id,business_name,contact_email,account_type) values
  ('70000000-0000-4000-8000-000000000001','Personal account','pb-personal-test@example.test','personal'),
  ('70000000-0000-4000-8000-000000000002','Test business','pb-business-test@example.test','business');

select ok(
  (select account_number ~ '^PB-PER-[0-9]{10}$' from public.merchant_profiles where user_id='70000000-0000-4000-8000-000000000001'),
  'personal accounts receive a PB-PER identifier'
);
select ok(
  (select account_number ~ '^PB-BIZ-[0-9]{10}$' from public.merchant_profiles where user_id='70000000-0000-4000-8000-000000000002'),
  'business accounts receive a PB-BIZ identifier'
);

select throws_ok(
  $test$update public.merchant_profiles set account_type='business' where user_id='70000000-0000-4000-8000-000000000001'$test$,
  'P0001','account_identity_is_immutable',
  'users cannot change their saved account type'
);
select throws_ok(
  $test$update public.merchant_profiles set account_number='PB-PER-0000000000' where user_id='70000000-0000-4000-8000-000000000001'$test$,
  'P0001','account_identity_is_immutable',
  'users cannot change their generated account number'
);

select * from finish();
rollback;
