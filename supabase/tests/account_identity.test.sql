begin;
select plan(3);
select has_column('public','merchant_profiles','account_type','merchant profiles store a canonical account type');
select has_column('public','merchant_profiles','account_number','merchant profiles store a persistent account number');
select has_trigger('public','merchant_profiles','merchant_profiles_guard_identity','account identity is guarded by a database trigger');
select * from finish();
rollback;
