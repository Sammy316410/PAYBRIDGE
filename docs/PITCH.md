# PAYBRIDGE — pitch and demo brief

**Tagline: Don't trust the screenshot. Verify the payment.**

## One-line description
PAYBRIDGE is a dual-account payment workspace. Businesses create payment requests, collect through Paystack's hosted sandbox checkout, and get provider-verified status, a balanced ledger and reconciliation in one place. Individuals get a clearly labelled personal preview.

## The problem
When a customer says "I've paid", a business is often shown a screenshot or a checkout success page. Neither proves that the provider received the exact amount, in the right currency, against the right reference, or that the payment was recorded correctly.

## The solution
PAYBRIDGE adds a merchant-side verification and traceability layer around the payment provider. Paystack stays the provider; PAYBRIDGE does not replace it.
1. A business creates a request with a unique reference.
2. The customer pays through Paystack's hosted sandbox checkout.
3. PAYBRIDGE authenticates the signed provider webhook.
4. The backend re-checks the transaction with Paystack's API: reference, currency and exact minor-unit amount.
5. Only then is the payment posted to a balanced double-entry ledger.
6. Reconciliation compares local records, provider records and ledger entries.
A browser redirect or customer-submitted payload can never mark a payment as paid.

## The edge: the "I've paid" test
Most demos only show the happy path. This one starts by trying to fool the product.
1. **Fool it.** Create a request and do not pay it. Open it and press **Verify provider payment**. Paystack reports it is not paid, so PAYBRIDGE refuses to mark it paid. A screenshot or a success page cannot change that. *Rehearse this on the demo device first; if the on-screen message is unclear, do not use this step.*
2. **Pay it.** Show a request already paid with a Paystack test card. It is marked verified only after the server-side provider check.
3. **Prove it.** Open **Ledger**: equal debit and credit totals. Open **Reconciliation**: both sandbox payments matched, zero exceptions.

## 90-second script
- **0-10s, hook:** "A customer says 'I've paid' and sends a screenshot. How does a business know? PAYBRIDGE, in sandbox mode, answers that."
- **10-30s, fool it:** On the Business dashboard, open an unpaid request and press Verify provider payment. "Paystack says unpaid, so PAYBRIDGE will not mark it paid. No screenshot or redirect can."
- **30-50s, pay it:** Show a paid request. "Verified against Paystack's API: reference, currency and exact amount. Signed webhooks are authenticated, and database-level duplicate event protection is enforced."
- **50-72s, prove it:** Open Ledger, point to equal debits and credits. Open Reconciliation: "Both sandbox payments matched, zero exceptions."
- **72-80s, honest scope and mobile:** Flip to the phone. "The Personal wallet, transfers and gift cards are simulations. No real money moves."
- **80-90s, next:** "Next we validate this with real merchants, then look at licensed partners for payouts and KYB. Don't trust the screenshot. Verify the payment."

## Likely judge questions
- **How is this different from the Paystack dashboard?** Paystack is the provider and stays the source of truth. PAYBRIDGE is the merchant-side layer: payment requests, independent verification, a balanced ledger and reconciliation in one workspace. Only Paystack is implemented today; the data model carries a provider code so others can be added later.
- **Is it real money?** No. Sandbox only. Live Paystack keys are rejected by the server.
- **What is simulated?** Personal transfers, wallet balance, gift cards, the notification bell and the demo PIN. Crypto payloads are review-only; nothing is verified on-chain.
- **What happens on a refund?** A signed refund webhook flags the payment for manual review and blocks re-posting. Automatic reversal is not built.
- **Business model?** Not decided. Say so; do not invent numbers.
- **Who is it for?** Small merchants who confirm payments by screenshot or transfer alert. Describe the person you have in mind; do not quote statistics you cannot source.

## Evidence you may state (hosted sandbox, checked 2026-12-13)
- 2 paid Paystack sandbox payments; 2 posted ledger transactions with 4 entries, all balanced.
- Two completed reconciliation runs, each with two matched items and zero exceptions.
- An invalid webhook signature returns HTTP 401.
- A database uniqueness constraint allows only one stored copy of a provider event.
- The retry scheduler calls the processor every five minutes with HTTP 200 responses.
- One of the two payments came through a signed webhook; the other was confirmed through manual provider verification.

## Do not claim
- That both payments arrived by webhook.
- That a valid signed webhook replay has been tested at the endpoint. It has not; only the database-level duplicate protection is verified.
- That every possible payment has been reconciled; say what the runs covered.
- Live payments, bank payouts, settlement, FX, custody, KYC/KYB or blockchain-verified crypto.
- That this is a licensed or production-ready payment gateway.
