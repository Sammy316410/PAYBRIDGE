# Ledger integrity audit — release blocker

## Confirmed live finding

The PAYBRIDGE Supabase project currently has the original ledger immutability trigger definitions from the applied migrations.

Two trigger functions inspect only the destination transaction on an entry update:

- `pb_prevent_posted_ledger_mutation()` chooses `NEW.transaction_id` for UPDATE and checks that transaction's status.
- `pb_check_ledger_entry_currency()` checks the destination transaction and account currency, but does not verify the source transaction.

This leaves an integrity gap: an UPDATE that moves an entry from a posted journal to a different pending journal can pass the destination-only checks. The posted journal would then no longer be immutable.

The finding was confirmed by reading the live PostgreSQL function definitions. No data was changed.

## Required correction

The next database migration must validate both sides of an UPDATE:

1. Resolve and lock the OLD transaction and NEW transaction.
2. Reject the operation if either transaction is posted or otherwise immutable.
3. For INSERT, validate the NEW transaction is pending and its currency matches the account.
4. For DELETE, validate the OLD transaction is pending.
5. Keep posted-journal reversal as a separate append-only journal workflow; never edit the original posted entries.

## Required database regression tests

Run these inside a disposable transaction or isolated Supabase development database:

- Moving an entry out of a posted journal is rejected.
- Moving an entry into a posted journal is rejected.
- Updating an entry belonging to a posted journal is rejected.
- Deleting an entry belonging to a posted journal is rejected.
- Adding or editing entries in a pending journal remains possible when currencies match.
- Mixed-currency entries remain rejected.
- Posting still requires at least two entries and equal debit/credit totals.

The tests must leave no fixture data behind.

## Current deployment boundary

- The PAYBRIDGE production database has the five payment-foundation migrations recorded in its migration history.
- The separate foreign-key performance-index migration present in the repository is not recorded in the live migration history.
- This audit and the application-side changes in this PR have not been deployed to Supabase or Cloudflare.
- Do not treat unit tests or a successful frontend build as proof of database-level ledger integrity.
- A database migration and its live regression tests are required before declaring the ledger/reconciliation quality gate complete.

The Supabase CLI was not available in the current execution environment, so a migration has not been generated. Do not hand-create or apply a production migration as a workaround.
