# Phase 4 — Paystack sandbox checkout

## Scope

This milestone adds a server-side Paystack **test-mode** checkout path for NGN, USD, GHS, KES and ZAR. It does not enable live payments, custody, FX conversion, payouts, or settlement.

## Flow

1. An authenticated merchant calls `create-fiat-checkout` with an amount, currency, customer email and idempotency key.
2. The Edge Function validates the request and creates a durable `pb_payment_intents` row before calling Paystack.
3. The server initializes a Paystack transaction using a test secret key and stores the returned hosted checkout URL.
4. The customer completes the provider's sandbox checkout.
5. The merchant calls `verify-fiat-checkout`. The server independently queries Paystack's Verify Transaction API.
6. PAYBRIDGE only sets the intent to `paid` if provider status, reference, currency and exact minor-unit amount all match.

## Safety and reliability

- Provider secrets are read only from Edge Function environment variables.
- Both functions reject anything except a Paystack `sk_test_` key.
- The browser never controls the payment status.
- Idempotency keys are bound to a canonical request hash. Reusing a key with changed input is rejected.
- An uncertain provider timeout becomes `unknown`; the client must retry verification against the same intent rather than create another charge.
- Checkout URLs are accepted only from Paystack's HTTPS checkout host.
- No ledger posting occurs in this milestone. Ledger posting is a separate atomic step after authoritative verification.

## Required deployment secrets

Set these in Supabase Edge Function Secrets (never in Vite variables or Git):

- `PAYSTACK_SECRET_KEY` — a Paystack test secret key beginning with `sk_test_`.
- `PAYBRIDGE_CHECKOUT_CALLBACK_URL` — optional HTTPS callback URL on the deployed PAYBRIDGE app.

No secret value belongs in this repository. The Edge Functions can be deployed without provider credentials, but checkout calls return a clear configuration error until a test key is supplied.

## Current implementation status

- The create, verify and list Edge Functions are deployed to the PAYBRIDGE Supabase project.
- The authenticated merchant dashboard now offers a fiat checkout option and lists provider-backed fiat intents.
- The Paystack callback reference is sent back to the server-side verifier; the browser redirect itself is never treated as proof of payment.
- Automated tests cover amount conversion, currency precision, payload validation and exact provider verification matching.

## Remaining verification gate

A Paystack test secret must be added through Supabase Edge Function Secrets before the hosted checkout can be exercised. The end-to-end test has not yet been performed, so the feature must still be labelled **sandbox integration pending provider credentials and live test**. The currently enabled provider route is limited to NGN, USD, GHS, KES and ZAR. It does not imply universal fiat coverage, FX conversion, payouts, live settlement or crypto-to-fiat conversion.
