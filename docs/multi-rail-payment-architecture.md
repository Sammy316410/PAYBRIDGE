# PAYBRIDGE multi-rail payment architecture

## Product goal

PAYBRIDGE should become a provider-neutral payment orchestration and reconciliation platform. It should present one merchant workflow while delegating actual collection and settlement to authorised payment providers.

"Universal" is a product ambition, not a claim that every country, currency, asset, or payment method is currently available. Availability depends on merchant country, provider approval, supported currency, settlement account, risk review, and applicable law.

## Payment families

1. **Fiat local rails** — bank transfer, cards, USSD, QR, and supported local methods. Nigeria is the first target market; NGN should be a first-class ISO 4217 currency.
2. **International fiat** — cards and local payment methods in currencies enabled for the merchant's country and provider account. USD, GBP, EUR, and other currencies must be enabled per provider and merchant; never assume all currencies are available.
3. **Digital assets** — USDC, USDT, and additional assets only where a specialist provider supports the asset/network combination and the merchant is eligible. Each network is a distinct rail and must be independently verified.

## Provider adapter contract

Each adapter should implement:
- `capabilities(merchantCountry)`: available methods, currencies, assets, networks, settlement currencies, and test/live availability.
- `createCheckout(request)`: create a provider-hosted checkout or payment instruction.
- `verifyWebhook(headers, rawBody)`: verify provider signatures before parsing trusted events.
- `normalizeEvent(event)`: map provider events to the internal event model.
- `verifyTransaction(reference)`: fetch transaction state from the provider's authoritative API when supported.
- `refund(reference, amount)`: only when the provider supports it and the merchant is approved.

Provider secrets must remain server-side. Never put secret keys in VITE_ browser variables. Never mark a payment paid from a browser-submitted claim or an unsigned webhook.

## Canonical payment model

A payment request must keep these concepts separate:
- `amount`: exact decimal amount in the requested currency/asset, stored as NUMERIC or integer minor units (never floating-point arithmetic for money).
- `currency_code`: ISO 4217 code for fiat (NGN, USD, GBP, EUR, etc.).
- `asset_code`: digital asset symbol (USDC, USDT, etc.).
- `network_code`: explicit chain/network identifier for digital assets; null for fiat.
- `rail_type`: fiat_card, fiat_bank_transfer, fiat_ussd, fiat_qr, crypto_wallet, or provider_defined.
- `provider` and `provider_reference`: authoritative provider identifiers.
- `settlement_currency`: currency the merchant actually receives, distinct from the customer's display currency.
- `quoted_exchange_rate`, `quote_expires_at`, and fee fields when conversion is involved.
- `status`: pending, processing, paid, underpaid, overpaid, expired, cancelled, failed, or review.

Fiat currency and crypto asset must not share a single ambiguous `asset` field. Do not perform currency conversion using a hard-coded or stale rate.

## Security and reconciliation

- Create checkout sessions on the server.
- Verify signed webhooks using each provider's documented signature scheme and raw request body.
- Fetch the provider's transaction record before final settlement where the provider offers a verification endpoint.
- Enforce idempotency on provider + provider transaction ID.
- Make webhook processing replay-safe and auditable.
- Keep merchant data isolated with RLS.
- Keep API keys, webhook secrets, and signing keys in server-side secret storage.
- Separate test and live credentials, endpoints, webhook secrets, and database records.
- Never represent sandbox events as real settlement.

## Staged delivery

### Stage 0 — reliability (current)
- Fix and verify signup, email delivery, sessions, request creation, and sandbox event verification.
- Preserve the current sandbox-only boundary.

### Stage 1 — currency-aware data model
- Add explicit currency, rail type, provider, and settlement fields.
- Add currency formatting and exact amount handling.
- Keep existing crypto sandbox records backward-compatible through a migration.

### Stage 2 — fiat provider sandbox
- Evaluate a Nigeria-capable provider for NGN bank transfer/card/USSD and approved international currencies.
- Integrate one provider through the adapter contract, using test credentials and signed test webhooks only.

### Stage 3 — crypto provider sandbox
- Evaluate a specialist provider for supported stablecoin/network combinations.
- Integrate one provider using hosted checkout, provider-side verification, and signed webhooks.

### Stage 4 — additional regions and providers
- Add providers based on merchant-country eligibility, local rails, settlement availability, fees, reliability, and compliance requirements.

### Stage 5 — production readiness
- Complete legal/regulatory assessment, provider underwriting, KYC/AML and sanctions obligations as applicable, security review, incident response, reconciliation, refunds/disputes, accounting, and operational support before enabling live payments.

## Initial provider research (not an endorsement or approval)

- Paystack documents NGN and USD availability for eligible Nigerian businesses and international card acceptance subject to business activation and approval. Its international eligibility rules exclude certain business categories, including cryptocurrency businesses. Therefore it may be suitable for a fiat adapter but must not be assumed suitable for crypto-related merchant activity.
- Flutterwave documents multiple currencies and country-specific payment methods. Availability and settlement still depend on the merchant's country, account, and enabled methods.
- Crypto collection needs a separate provider assessment; a fiat gateway's card support does not imply it can process stablecoin transfers.

## Current limitations

The current PAYBRIDGE database and UI are still a crypto/stablecoin sandbox prototype. They do not yet implement fiat collection, foreign-currency settlement, FX quotes, provider checkout sessions, or real blockchain verification. The current verifier validates simulated payload fields only.
