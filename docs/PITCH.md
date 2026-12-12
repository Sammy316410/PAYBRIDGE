# PAYBRIDGE — pitch and demo brief

## One-line description
PAYBRIDGE helps businesses collect payments and verify what actually happened, with a clear record from payment request to provider confirmation to balanced ledger entry.

## The problem
A payment link or a “success” screen is not enough for a business. The business still needs confidence that the provider confirmed the payment, that the amount and currency match the request, and that the transaction was recorded correctly.

## Our approach
PAYBRIDGE brings that workflow into one business workspace:
1. Create a payment request with a unique reference.
2. Send the customer to a hosted Paystack sandbox checkout.
3. Receive and authenticate the provider webhook.
4. Re-check the transaction with the provider API.
5. Post a balanced double-entry ledger journal and show the payment in the business activity view.

## What makes the demo meaningful
The key demonstration is not simply that a checkout page opens. It is that PAYBRIDGE does not trust a browser redirect or customer-submitted success claim. The backend checks the provider's confirmation before marking the intent paid and linking it to a balanced ledger posting.

## Demo boundaries
- Paystack checkout and the recorded payment lifecycle are sandbox-only.
- Personal transfers, wallet balances, gift cards and utility flows are simulations.
- The provider-backed transfer fixture is restricted to the Business-side demo route.
- No live bank transfers, settlement, FX, custody, or blockchain-verified crypto payments are available.
- Current hosted evidence is partial: one authenticated sandbox webhook, two posted balanced ledger transactions, and no reconciliation run yet. Invalid-signature, replay, mismatch, retry/recovery and full UI agreement cases remain unverified.

## Suggested 90-second demo
1. Open the Business sign-in and dashboard.
2. Create a small sandbox payment request and show its unique reference.
3. Open the hosted Paystack test checkout and complete the sandbox flow.
4. Return to PAYBRIDGE and show the provider-verified payment status.
5. Open the ledger view and show the matching posted journal with equal debit and credit totals.
6. Close by stating the boundary: this is a working sandbox prototype, not a live financial service.

## Spoken pitch
“Businesses need more than a payment link. They need to know that a payment was actually confirmed and recorded correctly. PAYBRIDGE connects the collection flow to provider verification and a balanced ledger in one workspace. A business creates a request, the customer checks out through Paystack's sandbox, and PAYBRIDGE verifies the provider's confirmation before posting the transaction. Our demo focuses on trust and traceability—not just a checkout screen. Personal payment tools are simulations today, and we are not claiming live bank rails or real-money settlement.”
