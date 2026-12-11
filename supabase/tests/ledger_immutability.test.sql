-- PAYBRIDGE ledger immutability regression tests.
-- Run against an isolated local Supabase database with: supabase test db.
-- These tests must never be run against the production project.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into public.pb_ledger_accounts (id, ledger_code, account_code, currency_code, account_type)
values
 ('10000000-0000-4000-8000-000000000001', 'test:ledger-immutability', 'ngn-debit', 'NGN', 'asset'),
 ('10000000-0000-4000-8000-000000000002', 'test:ledger-immutability', 'ngn-credit', 'NGN', 'liability'),
 ('10000000-0000-4000-8000-000000000003', 'test:ledger-immutability', 'usd-account', 'USD', 'asset');

insert into public.pb_ledger_transactions
 (id, ledger_code, external_reference, idempotency_key, currency_code, description)
values
 ('20000000-0000-4000-8000-000000000001', 'test:ledger-immutability', 'posted-source', 'posted-source', 'NGN', 'posted source journal'),
 ('20000000-0000-4000-8000-000000000002', 'test:ledger-immutability', 'pending-target', 'pending-target', 'NGN', 'pending destination journal'),
 ('20000000-0000-4000-8000-000000000003', 'test:ledger-immutability', 'posted-target', 'posted-target', 'NGN', 'posted destination journal'),
 ('20000000-0000-4000-8000-000000000004', 'test:ledger-immutability', 'single-entry', 'single-entry', 'NGN', 'single-entry journal'),
 ('20000000-0000-4000-8000-000000000005', 'test:ledger-immutability', 'unbalanced', 'unbalanced', 'NGN', 'unbalanced journal'),
 ('20000000-0000-4000-8000-000000000006', 'test:ledger-immutability', 'reversed', 'reversed', 'NGN', 'reversed journal');

insert into public.pb_ledger_entries (id, transaction_id, account_id, direction, amount_minor)
values
 ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'credit', 100),
 ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'credit', 100),
 ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'credit', 100),
 ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'credit', 99),
 ('30000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'debit', 100),
 ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000002', 'credit', 100);

update public.pb_ledger_transactions
set status = 'posted', posted_at = now()
where id in (
 '20000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000003'
);

update public.pb_ledger_transactions
set status = 'reversed'
where id = '20000000-0000-4000-8000-000000000006';

select throws_ok(
 $$update public.pb_ledger_entries set transaction_id = '20000000-0000-4000-8000-000000000002'
   where id = '30000000-0000-4000-8000-000000000001'$$,
 'P0001', 'posted_ledger_entries_are_immutable',
 'cannot move an entry out of a posted journal'
);

select throws_ok(
 $$update public.pb_ledger_entries set transaction_id = '20000000-0000-4000-8000-000000000003'
   where id = '30000000-0000-4000-8000-000000000003'$$,
 'P0001', 'ledger_transaction_is_immutable',
 'cannot move an entry into a posted journal'
);

select throws_ok(
 $$update public.pb_ledger_entries set amount_minor = 101
   where id = '30000000-0000-4000-8000-000000000001'$$,
 'P0001', 'posted_ledger_entries_are_immutable',
 'cannot edit an entry in a posted journal'
);

select throws_ok(
 $$delete from public.pb_ledger_entries where id = '30000000-0000-4000-8000-000000000001'$$,
 'P0001', 'posted_ledger_entries_are_immutable',
 'cannot delete an entry in a posted journal'
);

select lives_ok(
 $$insert into public.pb_ledger_entries (transaction_id, account_id, direction, amount_minor)
   values ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'debit', 1)$$,
 'a matching-currency entry can be added to a pending journal'
);

select throws_ok(
 $$insert into public.pb_ledger_entries (transaction_id, account_id, direction, amount_minor)
   values ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'debit', 1)$$,
 'P0001', 'ledger_entry_currency_mismatch',
 'mixed-currency journal entries are rejected'
);

select throws_ok(
 $test$update public.pb_ledger_entries set amount_minor = 101
   where id = '30000000-0000-4000-8000-000000000010'$test$,
 'P0001', 'ledger_transaction_is_immutable',
 'reversed journal entries are immutable'
);

select throws_ok(
 $test$select public.pb_post_ledger_transaction('20000000-0000-4000-8000-000000000004'::uuid)$test$,
 'P0001', 'ledger_requires_at_least_two_entries',
 'posting requires at least two journal entries'
);

select throws_ok(
 $$select public.pb_post_ledger_transaction('20000000-0000-4000-8000-000000000005'::uuid)$$,
 'P0001', 'ledger_transaction_unbalanced',
 'posting rejects unequal debit and credit totals'
);

select * from finish();
rollback;
