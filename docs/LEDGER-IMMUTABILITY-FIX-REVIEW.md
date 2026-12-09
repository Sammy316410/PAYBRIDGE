# Ledger immutability fix — implementation review

## Confirmed defect

The original `pb_prevent_posted_ledger_mutation()` checked only the transaction referenced by `NEW.transaction_id` on UPDATE. An entry could therefore be moved out of a posted journal into a pending journal: the destination passed the check while the original posted journal was not inspected.

The currency trigger also checked only the destination transaction.

## Implemented correction

Generated through `supabase migration new ledger_immutability_fix`:

`supabase/migrations/20261209091700_ledger_immutability_fix.sql`

The migration updates three trigger functions:

1. `pb_check_ledger_entry_currency()` now validates the source and destination journals on UPDATE, validates the destination on INSERT, and checks account/journal currency consistency.
2. `pb_prevent_posted_ledger_mutation()` independently protects both sides of UPDATE and the source journal on DELETE.
3. `pb_guard_ledger_transaction_mutation()` treats every non-pending journal state, including reversed, as immutable.

For UPDATE, both journal rows are locked in deterministic UUID order to reduce deadlock risk. Posted-journal reversal remains an append-only new-journal operation. Privileged functions retain an empty search path and fully qualified object references.

## Database regression coverage and verification

`supabase/tests/ledger_immutability.test.sql` contains eight pgTAP checks:

- Moving an entry out of a posted journal is rejected.
- Moving an entry into a posted journal is rejected.
- Editing a posted journal entry is rejected.
- Deleting a posted journal entry is rejected.
- A matching-currency entry can be added to a pending journal.
- A mixed-currency entry is rejected.
- Posting a journal with fewer than two entries is rejected.
- Posting an unbalanced journal is rejected.

**Verified on 2026-12-09 in an isolated local Supabase stack:**

- `supabase start`: passed.
- `supabase db reset --local`: all committed migrations, including the new migration, applied successfully.
- `supabase test db --local`: PASS — 1 file, 8 tests.
- Deno Edge Function type checks: passed.
- JavaScript tests: 51 passed, 0 failed.
- Frontend production build: passed.

GitHub Actions run: https://github.com/Sammy316410/PAYBRIDGE/actions/runs/48268890718

## Deployment boundary

The migration is committed only to the `paybridge-command-centre` development branch. It has **not** been applied to the hosted production database, and no production deployment, secret change, or live-payment activation has occurred.

The hosted Paystack sandbox checkout → signed webhook → authoritative provider verification → ledger posting test remains outstanding. Do not merge or deploy until that test and the full release review pass, with any hosted database migration separately authorized.

## Additional review points

- Preserve `search_path = ''` on privileged database functions and fully qualify referenced objects.
- Do not broaden table grants or add client RLS policies to silence advisor notices; the relevant ledger tables remain inaccessible to `anon` and `authenticated`.
- Review foreign-key index migration history before applying the repository's additive index migration to any hosted database.
