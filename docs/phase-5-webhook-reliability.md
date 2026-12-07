# Phase 5 — Paystack webhook security and recovery

## Implemented

- Public `paystack-webhook` endpoint with no Supabase JWT requirement; every request must pass Paystack HMAC verification before it can write to the inbox.
- Raw request bytes are used for signature verification. The current timestamped `Paystack-Signature` format is supported with a five-minute replay window and all supplied v1 signatures are checked. The legacy `X-Paystack-Signature` HMAC-SHA512 format is supported as a migration fallback.
- Only sandbox events are accepted. A configured live Paystack API key disables this endpoint.
- A verified event is persisted in `pb_provider_webhook_inbox` before returning HTTP 200.
- Provider + environment + event identity uniqueness prevents duplicate deliveries from being inserted twice.
- `process-paystack-webhook` is protected by Supabase secret-key authentication and is not callable anonymously.
- The processor claims inbox rows, checks the provider transaction ID, fetches the transaction from Paystack, compares reference/currency/exact minor-unit amount and only then marks the payment intent paid.
- Non-matching successful provider transactions are placed into review; they are not marked paid.
- Transient failures are retained with exponential retry scheduling. Stale processing claims can be recovered, and the processor has a batch mode for up to 25 due events.

## Required Supabase Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets. Never place them in browser variables or Git.

- `PAYSTACK_SECRET_KEY`: Paystack test secret beginning `sk_test_`.
- `PAYSTACK_WEBHOOK_SIGNING_SECRET`: test-mode webhook signing secret beginning `whsec_`.

The receiver can temporarily verify the legacy `X-Paystack-Signature` using the test secret key, but the preferred setup is the dedicated webhook signing secret and `Paystack-Signature` header.

The internal processor invokes another Edge Function using the project's default Supabase secret key, read from the platform-provided `SUPABASE_SECRET_KEYS` mapping. No extra shared processor token is stored in source code.

## Paystack test dashboard setup

1. In Paystack test mode, configure the webhook URL as:
   `https://rlksruiwklwgrekcsngx.supabase.co/functions/v1/paystack-webhook`
2. Generate a test webhook signing secret and store it in Supabase Edge Function Secrets as `PAYSTACK_WEBHOOK_SIGNING_SECRET`.
3. Store the Paystack test API secret as `PAYSTACK_SECRET_KEY`.
4. Run a sandbox checkout from the PAYBRIDGE merchant dashboard.
5. Confirm the signed webhook appears in the PAYBRIDGE inbox and the matching payment intent is updated only after Paystack API verification.
6. Send a duplicate delivery and confirm it is acknowledged without a second inbox record or second payment posting.

## Recovery

The internal `process-paystack-webhook` endpoint supports a batch request body of `{"batch":true}`, authenticated with the Supabase secret key in the `apikey` header. It processes up to 25 due events. This is intended for a scheduled Supabase Cron trigger or operator-run recovery. The durable retry metadata is in place, but an automatic recurring Cron trigger has not yet been configured.

## Verification status

- Migration `20261207000200_webhook_processing_reliability.sql` applied successfully; all three retry metadata columns were confirmed in the live schema.
- `paystack-webhook` and `process-paystack-webhook` deployed successfully.
- Unit tests cover timestamped signature parsing, timestamp freshness, constant-time comparison, raw-body tamper detection and legacy signature verification.
- Full CI is pending after the timestamp parser correction.
- Provider end-to-end testing is still blocked until test credentials and the test webhook signing secret are configured.

## Scope boundary

This is a sandbox-only Paystack webhook path. It does not enable live funds, payouts, FX, custody, blockchain settlement, or other payment providers.
