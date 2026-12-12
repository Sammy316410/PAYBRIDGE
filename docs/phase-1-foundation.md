# PAYBRIDGE Phase 1 — Universal payment foundation

## Research findings converted into engineering rules

1. Provider test and live environments are separate. Provider credentials must remain server-side. Paystack documents separate test/live keys and warns against exposing secret keys in browser code. Flutterwave likewise provides test-mode payment and payout simulation and requires server-side secret-key handling.
2. Webhook notifications are asynchronous and must be authenticated. Paystack requires signature verification and recommends promptly acknowledging webhook deliveries; Flutterwave instructs integrators to verify webhook signatures before updating payment state.
3. A provider API response or browser redirect is not final settlement evidence. PAYBRIDGE must verify provider-side transaction state where the provider supports authoritative verification.
4. Currency display, transaction acceptance and settlement are distinct capabilities.
5. Fiat currency codes and digital-asset symbols/networks are different domains and must not share one ambiguous field.
6. Monetary calculations must use exact decimal parsing and integer minor units for fiat.

References:
- Paystack authentication: https://paystack.com/docs/api/authentication/
- Paystack webhooks: https://paystack.com/docs/payments/webhooks/
- Flutterwave quickstart: https://developer.flutterwave.com/docs/quickstart
- Flutterwave authentication: https://developer.flutterwave.com/docs/authentication
- Flutterwave webhooks: https://developer.flutterwave.com/docs/webhooks

## Implemented in Phase 1

- Canonical payment model in src/lib/payment-model.js.
- Separate fiat currency catalogue with explicit minor-unit precision.
- Explicit rail types for fiat and digital-asset payment families.
- Exact decimal-to-minor-unit conversion using BigInt.
- Separate currencyCode, assetCode and networkCode fields.
- Currency capability model currently marks fiat currencies as display-only until a provider route is integrated and verified.
- Idempotency requirement for canonical payment intents.
- Shared lifecycle vocabulary including unknown, reconciliation_pending and reconciled.
- Automated tests for precision, invalid values, capability separation and intent validation.

## Deliberate limitations

This phase does not activate fiat collection, payouts, FX, custody or settlement. Currency entries are display metadata only. A provider adapter and server-side capability check must explicitly enable a route before any payment can be represented as transactable. The existing crypto sandbox remains a simulation and is not proof of blockchain settlement.

## Acceptance criteria

- No fiat amount is calculated with binary floating-point arithmetic.
- NGN, USD, EUR, GBP, CAD, AUD, JPY, KWD, GHS, KES, ZAR, XOF and XAF can be represented for display.
- Unsupported precision is rejected rather than silently rounded.
- Fiat currency cannot be confused with a token symbol or blockchain network.
- Every canonical payment intent has a stable reference and idempotency key.
- Automated tests and production build pass.
