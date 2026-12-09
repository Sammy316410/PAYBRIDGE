begin;
select plan(2);
select has_column('public','merchant_profiles','account_type','merchant profiles store a canonical account type');
select has_column('public','merchant_profiles','account_number','merchant profiles store a persistent account number');
select * from finish();
rollback;
