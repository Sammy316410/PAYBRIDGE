# Personal and business account identity

## Account types

PAYBRIDGE signup records one account type: `personal` or `business`.

- Personal sign-in accepts only a Personal profile and routes to the dedicated personal dashboard.
- Business sign-in accepts only a Business profile and routes to the merchant workspace.
- Existing merchant profiles are backfilled as Business to preserve existing accounts.
- Account type is stored in `merchant_profiles`; user-editable Auth metadata is used only as the initial signup choice when a profile does not yet exist.

## Account numbers

The database generates one persistent identifier when a profile is first inserted:

- Personal: `PB-PER-` plus a generated 10-digit suffix.
- Business: `PB-BIZ-` plus a generated 10-digit suffix.

The number is stored under a unique constraint and is not regenerated on login. A database trigger prevents a user from changing the saved account type or account number through ordinary profile updates. These are PAYBRIDGE sandbox identifiers, not bank account numbers and not proof of a regulated payment account.

## Access control

The profile table has row-level security. Authenticated users can read and update their own profile and insert their own profile. The database trigger protects account identity fields; the account-number generator and trigger functions are not directly executable by public client roles.

## Verification

The generated migration is created through `supabase migration new account_identity` in the isolated CI environment. Local verification on 2026-12-09:

- Local Supabase database reset applied the complete migration chain.
- pgTAP: 2 files, 12 tests passed (3 account-identity checks and 9 ledger-immutability checks).
- Deno Edge Function type checks passed.
- JavaScript tests: 51 passed, 0 failed.
- Frontend production build passed.

The migration is committed to `paybridge-command-centre` only. It has not been applied to the hosted production database. The Personal dashboard currently displays the account identifier and a clear sandbox notice; it does not represent a real wallet balance or enable real-money transfers.
