# Ledger immutability fix — implementation review

## Confirmed defect

The current `pb_prevent_posted_ledger_mutation()` checks only the transaction referenced by `NEW.transaction_id` on UPDATE. An entry can therefore be moved out of a posted journal into a pending journal: the destination passes the check, while the original posted journal is not inspected.

The currency trigger also checks only the destination transaction. It does not independently protect the source journal during UPDATE.

## Required trigger behavior

The fix must protect both sides of an UPDATE, not just the destination:

1. INSERT: lock and validate the destination journal; it must be pending, and its currency must match the account currency.
2. UPDATE: lock both OLD and NEW journal rows in deterministic UUID order to reduce deadlock risk; reject if either journal is immutable; validate destination journal/account currency.
3. DELETE: lock and validate the OLD journal; reject deletion when its journal is immutable.
4. Treat every non-pending journal state as immutable, including posted and reversed. Reversal must be represented by a new append-only journal, not by editing an old journal.
5. Preserve the existing journal-posting rule: at least two entries, equal debit and credit totals, and a single journal currency.

The currency and immutability triggers should use consistent lock ordering. The immutable guard should remain an independent defence even if the currency trigger also checks OLD and NEW.

## Regression coverage added

`supabase/tests/ledger_immutability.test.sql` adds eight pgTAP checks:

- Moving an entry out of a posted journal is rejected.
- Moving an entry into a posted journal is rejected.
- Editing a posted journal entry is rejected.
- Deleting a posted journal entry is rejected.
- A matching-currency entry can be added to a pending journal.
- A mixed-currency entry is rejected.
- Posting a journal with fewer than two entries is rejected.
- Posting an unbalanced journal is rejected.

Run only against a disposable local Supabase database using `supabase test db`. Never point this test suite at the production project.

## Current verification limits

The test file has been committed, but it has not yet been executed: the current working environment does not have the Supabase CLI, Docker, or psql available. The existing GitHub build workflow checks Edge Function types, JavaScript tests and the frontend build; it does not execute pgTAP SQL tests.

Do not mark the ledger defect fixed until the trigger migration is generated with `supabase migration new`, applied to an isolated local database, and all regression tests pass. The live project must remain unchanged until that evidence exists and the user separately authorizes any production migration.

## Additional review points

- Preserve the existing `search_path = ''` on privileged database functions and fully qualify referenced objects.
- Do not broaden table grants or add client RLS policies to silence advisor notices; the relevant ledger tables are currently inaccessible to `anon` and `authenticated`.
- Review foreign-key index migration history before applying the repository's additive index migration to any hosted database.
