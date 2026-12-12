# PAYBRIDGE Phase 2 — Provider routing and trust boundary

## Research findings

- Paystack's current guidance requires webhook signature verification against the raw request body. Its newer signing-secret format includes a timestamp and HMAC SHA-512 signature; old signature formats may remain during transition.
- Paystack explicitly says to verify the transaction from the server and only fulfil when the authoritative transaction status is successful and expected amount/reference match.
- Flutterwave instructs integrators to verify webhook signatures and re-query its API to confirm transaction status, amount, currency and reference before fulfilling.
- Flutterwave v4 documents idempotency keys on POST requests through the X-Idempotency-Key header.
- Both providers offer test environments, but sandbox access does not mean live account approval or settlement capability.

Sources:
- Paystack webhook signature verification: https://paystack.com/docs/payments/webhooks/
- Paystack payment verification: https://paystack.com/docs/v2/payments/online/verify-payments
- Paystack quickstart: https://paystack.com/docs/v2/payments/online/quickstart
- Flutterwave webhooks: https://developer.flutterwave.com/docs/webhooks
- Flutterwave transaction verification: https://developer.flutterwave.com/docs/transaction-verification
- Flutterwave idempotency: https://developer.flutterwave.com/v4.0/docs/idempotency

## Implemented

- Provider definitions with explicit mode, country, currency, asset, network and rail capabilities.
- Readiness checks requiring enabled status, approved account, configured credentials and configured webhook secret.
- Fail-closed route resolution: no provider is selected unless every route condition matches.
- Deterministic provider priority and alternative route reporting.
- A payment acceptance gate that requires a verified webhook signature and authoritative provider transaction confirmation.
- Exact comparison of reference, currency and integer minor-unit amount.
- Automated tests for readiness, route eligibility, fail-closed behaviour, signature rejection and transaction mismatches.

## Not implemented yet

No live or sandbox provider API calls are made by this phase. No provider secrets are stored. The definitions are contracts for subsequent server-side adapters. The frontend must not be allowed to declare a provider ready or mark a transaction paid.

## Acceptance criteria

- Provider readiness is server-controlled.
- An unsupported country/currency/rail route is rejected.
- No provider route is selected when the provider is incomplete or disabled.
- A webhook alone cannot mark a payment paid.
- A provider transaction with mismatched amount, currency or reference cannot be accepted.
