# PAYBRIDGE global identity, currency and security architecture

## Product rule
One global PAYBRIDGE identity; country-specific onboarding; multiple currency-denominated accounts; a location-aware display preference; explicit user-controlled conversion; separate authentication and payment authorisation.

## Identity model
- The proposed PAYBRIDGE Global Account Number (PGAN) is an internal recipient identifier, not a bank account number.
- PGAN is exactly ten digits, randomly assigned server-side after account eligibility checks, and unique across the PAYBRIDGE namespace.
- Production issuance requires a cryptographically secure server-side generator, a database UNIQUE constraint, collision retry, rate limiting and ownership checks. The client-side generator in this branch is demo-only and must not issue production identifiers.
- An external bank account number can only be allocated by an authorised banking/payment partner. PAYBRIDGE must never imply that an internally generated PGAN is accepted by external banks.

## Country-specific KYC orchestration
The Global KYC Engine selects a verification policy using the user's declared legal residence and product eligibility, not GPS or time zone.
- Nigeria demo policy: BVN-based identity lookup, face match/liveness, and exception handling for identity-data mismatches. NIN may be an alternate or additional route only where required by the partner or applicable rules.
- Ghana preview: Ghana Card route and any required biometric/liveness checks.
- United States preview: SSN or permitted alternatives, government ID and trusted data-source checks as required. SSN is not universally the sole method.
- Business onboarding is separate KYB: registration details, beneficial owners, authorised representatives and entity verification.
- All live checks require user consent, an authorised provider, local legal review, data minimisation, retention controls and a documented manual-review path.
- Hackathon flows are simulations only. Never collect actual BVN, NIN, SSN, Ghana Card numbers, identity documents or biometric samples.

## Currency and travel
- Each wallet/account balance is stored in its actual currency and never changes merely because the user travels.
- In AUTO display mode, the interface may suggest a display currency based on a trusted country signal. User preference overrides the suggestion.
- GPS is permission-based and only a location hint; time zone is a weak secondary signal. Neither changes legal residence, KYC policy, account ownership or wallet currency.
- A converted display value is informational and must show the FX source, timestamp and rate. It is not a conversion or spendable balance.
- Actual FX conversion is a separate explicit transaction with a quoted rate, fees, expiry and confirmation.

## Authentication and transaction security
- Login authentication and payment authorisation are separate controls.
- Production payment PINs must be verified server-side using a secure password-hashing scheme; never store plaintext PINs or expose a PIN hash to the browser.
- Apply attempt throttling, progressive lockouts, secure reset/recovery, new-device alerts, session revocation, step-up verification, recipient-change checks, velocity limits and risk-based review.
- Device biometrics should use platform authentication APIs; do not collect or store raw biometric templates.
- Audit events should be append-only and record actor, action, timestamp, outcome and correlation ID without logging secrets or full identity numbers.
- Fraud decisions need human review and appeal paths; travel or a changed IP alone must not automatically freeze an account.

## Financial integrity
- All production balances derive from posted ledger entries, never random frontend values.
- Every transfer requires a server-side atomic ledger operation, idempotency key, sufficient-funds check, currency match, recipient resolution and separate authorisation.
- Cross-currency transfers require an explicit FX quote and balanced postings in each currency.
- Provider webhooks must be signature-verified, deduplicated, persisted before acknowledgement, re-verified against the provider and posted atomically.
- Crypto payment events in this prototype are payload-validation simulations; they are not blockchain confirmations or settlement.

## Hackathon implementation boundary
Working foundation: merchant auth, payment requests, sandbox verifier, Paystack test checkout/verification, signed webhook inbox/processing, ledger posting and reconciliation.
Demo-only: public sample dashboard, transfer and gift-card flows, identity/KYC preview, security toggles and any sample PGAN.
Not live: customer wallet custody, real account issuance, real transfers/payouts, FX conversion, crypto chain verification, BVN/NIN/SSN/Ghana Card checks, biometrics, device-risk telemetry, fraud scoring or production payment PIN.

## Person-to-person transfers: global PAYBRIDGE and local bank rails
- The send-money experience has two explicit routes: **To PAYBRIDGE** and **To Other Banks**. Do not mix these with incoming payment requests.
- **To PAYBRIDGE** resolves a recipient using the globally unique 10-digit PGAN. Lookup is global and independent of the sender's or recipient's country. Return only the minimum recipient confirmation data needed (for example, verified display name and country); do not reveal private profile details. Never treat a PGAN as an external bank account number.
- **To Other Banks** is a local payout route selected by the country where the recipient's bank account is held. Initial scope is domestic/local rails for each supported market: Nigeria-to-Nigeria, US-to-US, and Ghana-to-Ghana only when a suitable provider and compliance coverage are available.
- Bank directories must come from the contracted payout provider or an authoritative network directory, with provider bank codes, supported account types, availability and freshness metadata. Do not claim universal bank coverage or hardcode a static list as proof of coverage. US routing/ACH requirements differ from Nigerian bank-code and local-transfer requirements.
- A Nigeria-to-US bank payout is a separate cross-border remittance/correspondent payout corridor, not a local transfer. Keep it out of the initial scope; add only after provider coverage, FX quote/fees, compliance checks, delivery estimates, disclosures and legal review are established.
- Recipient/account-name enquiry must be performed by the authorised provider where available. Show the resolved recipient and destination details for user review before any transaction can be submitted.
- For this hackathon build, all transfer routes remain **non-settling simulations**. Use clearly labelled test fixtures only; do not debit a balance, create a spendable wallet balance, contact a bank, or imply that a transfer was completed. No real payment credentials, account credentials or identity numbers should be collected.
- A future live transfer requires server-side recipient resolution, transaction limits, risk checks, explicit authorisation, idempotency, atomic ledger postings, provider submission, asynchronous status tracking, reconciliation and a clear reversal/complaint process. A browser-only success state is never proof of settlement.
