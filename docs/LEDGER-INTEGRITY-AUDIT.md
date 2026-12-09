# Ledger integrity audit — release blocker

## Confirmed live finding

The PAYBRIDGE production Supabase project still has the original ledger immutability trigger definitions from the applied migrations.

Two trigger functions inspect only the destination transaction on an entry UPDATE:

- `pb_prevent_posted_ledger_mutation()` chooses `NEW.transaction_id` for UPDATE and checks that transaction's status.
- `pb_check_ledger_entry_currency()` checks the destination transaction and account currency, but does not verify the source transaction.

This leaves an integrity gap in the hosted production database: an UPDATE that moves an entry from a posted journal to a different pending journal can pass the destination-only checks. The posted journal would then no longer be immutable. The finding was confirmed by reading the live PostgreSQL function definitions. No data was changed.

## Development-branch correction — implemented and tested

The correction is committed on `paybridge-command-centre` as:

`supabase/migrations/20261209091700_ledger_immutability_fix.sql`

The migration locks and validates both OLD and NEW journals on UPDATE, validates the relevant journal on INSERT/DELETE, enforces account/journal currency matching, and treats every non-pending journal state as immutable.

Isolated local verification on 2026-12-09:

- Supabase local stack started successfully.
- `supabase db reset --local` applied the migration chain successfully.
- `supabase test db --local`: PASS — 1 file, 9 tests.
- Deno checks passed.
- JavaScript tests passed: 51/51.
- Frontend production build passed.

Run: https://github.com/Sammy316410/PAYBRIDGE/actions/runs/48268890718

## Hosted release requirements

The development migration has **not** been applied to the hosted production database. Do not treat local test success as evidence that production has been fixed.

Before any production release:

1. Complete the hosted Paystack sandbox checkout → signed webhook → authoritative provider verification → ledger posting test.
2. Review the generated migration and the complete release diff.
3. Separately authorize and schedule the hosted database migration.
4. Verify the deployed database function definitions and run appropriate post-migration checks.
5. Keep live-payment activation out of scope; the current product remains sandbox/demo-only.

The separate foreign-key performance-index migration present in the repository is not recorded in the live migration history. Do not apply it as part of this fix without a separate review.
