# PAYBRIDGE — merchant-flow test plan

## Safety boundary

Use only a test merchant account and sandbox-generated event payloads. Do not connect a wallet, send funds, paste a real transaction hash, or describe a successful sandbox result as an on-chain payment confirmation.

## Preconditions

- PAYBRIDGE frontend is running with the Supabase project URL and publishable key configured.
- Supabase project is active.
- The `verify-payment-event` Edge Function is active.
- Email confirmation settings are understood. If signup requires email confirmation, confirm the test account before signing in.

## Test A — account and merchant profile

1. Open the app and choose **Create an account**.
2. Register using an email address you control for testing and a test business name.
3. If email confirmation is required, complete it, then sign in.
4. Confirm the merchant dashboard loads without an authentication or profile-provisioning error.

Expected:
- A row exists in `merchant_profiles` for the authenticated user ID.
- The profile contains the test business name and account email.
- No service-role key is present in frontend environment variables.

## Test B — create and reload a payment request

1. Create a small sandbox request, for example 12.50 USDC on Base.
2. Use a fictional customer name and a test description.
3. Note the generated payment reference.
4. Reload the page and sign back in if needed.

Expected:
- The request is present in `payment_requests`.
- The request belongs to the signed-in merchant.
- The request remains visible after reload and is still pending.

## Test C — matching sandbox event

1. Open the request details.
2. Choose the matching-payment scenario.
3. Run the sandbox verification.

Expected:
- The UI reports a sandbox event accepted.
- The request status becomes verified/paid in the UI.
- A corresponding `payment_events` row is stored with `source = 'sandbox'` and `verification_status = 'verified'`.
- The event references the correct request and merchant.
- Reloading the dashboard still shows the request as paid.

## Test D — mismatch scenarios

Create a fresh pending request for each case, then run one scenario at a time:
- Underpayment
- Overpayment
- Wrong network
- Wrong asset
- Wrong reference
- Wrong destination

Expected:
- Each event is recorded as requiring review, with the specific reason saved.
- The request is not marked paid.
- The dashboard clearly shows that manual review is required.

## Test E — duplicate transaction event

1. Submit a matching sandbox event for a request.
2. Attempt to submit the same transaction hash again.

Expected:
- The second submission is rejected as a duplicate.
- No second event row is created for that network/hash pair.

## Test F — ownership and permissions

- A merchant must only be able to read their own payment requests.
- An authenticated browser client must not be able to update `payment_requests.status`.
- An authenticated browser client must not be able to read or insert `payment_events`.
- An authenticated browser client must not be able to read webhook delivery records or webhook secret hashes.

These permission boundaries have been checked directly in the database catalog, but cross-account behavior still needs a two-account manual test.

## Record the result

Mark each test PASS/FAIL and capture the non-sensitive error message if one occurs. Never include passwords, access tokens, refresh tokens, secret keys, or real transaction details in screenshots or bug reports.

## Current status

Automated unit tests/build and database permission checks have passed. The live signup → request creation → sandbox verification → reload journey has not yet been completed, so the overall merchant flow must remain marked **not yet verified**.
