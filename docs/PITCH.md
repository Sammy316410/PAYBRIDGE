# PAYBRIDGE — pitch and demo brief

## One-line description
PAYBRIDGE is a dual-account payment workspace. Individuals get a clearly labelled personal preview; businesses get a merchant workspace for creating payment requests, checking provider confirmations and viewing posted ledger records.

## The problem
When a customer says “I've paid”, a business may be shown a screenshot or redirected to a success page. That alone is not enough to confirm the provider received the exact amount in the expected currency, or that the transaction was recorded correctly.

## Our approach
PAYBRIDGE adds a merchant-side operations and traceability layer around the payment provider:
1. A business creates a payment request with a unique reference.
2. The customer checks out through Paystack's hosted sandbox checkout.
3. PAYBRIDGE receives and authenticates the provider webhook.
4. The backend re-checks the transaction with Paystack's API.
5. The verified payment is posted to a balanced double-entry ledger, which the Business dashboard can now display as read-only journal lines.

PAYBRIDGE does not replace Paystack. In this prototype, Paystack remains the payment provider; PAYBRIDGE brings the request, verification and ledger evidence together in the merchant workspace.

## Dual-account experience
- **Personal:** a separate account and consumer-style preview. Wallet balances, transfers, gift cards and utility actions are simulations; they do not move funds.
- **Business:** a separate merchant workspace with payment requests, hosted Paystack sandbox checkout, provider verification, reconciliation tools and a read-only ledger view.

## Demo boundaries and evidence
- Paystack checkout and the recorded payment lifecycle are sandbox-only.
- Personal transfers, wallet balances, gift cards and utility flows are simulations.
- The provider-backed transfer fixture is restricted to the Business-side demo route.
- No live bank transfers, settlement, FX, custody, or blockchain-verified crypto payments are available.
- Hosted evidence currently shows two paid sandbox intents and two posted balanced ledger transactions. One payment has a processed webhook with a verified signature; the other paid intent was completed through the manual provider-verification path and does not have a webhook row.
- Reconciliation has not yet been run on hosted. Invalid-signature, replay, mismatch, retry/recovery and full UI agreement cases remain unverified.

## Suggested 90-second demo
1. Open the Business sign-in and dashboard.
2. Create a small sandbox payment request and show its unique reference.
3. Open the hosted Paystack test checkout and complete the sandbox flow.
4. Return to PAYBRIDGE and show the provider-verified payment status.
5. Open **Ledger** in the Business sidebar. Show the journal lines and equal debit/credit totals for a posted transaction.
6. Explain that the ledger screen is read-only and displays hosted records; close by stating this is a sandbox prototype, not a live financial service.

## 30-second spoken pitch
“When a customer says ‘I've paid’, a business needs more than a screenshot or a success page. PAYBRIDGE connects the payment request to provider verification and a balanced ledger in one merchant workspace. A business creates a request, the customer checks out through Paystack's hosted sandbox, and PAYBRIDGE verifies the provider's confirmation before posting the journal. Our hosted sandbox already contains two paid transactions and two balanced ledger journals, including one confirmed through the signed-webhook path. Today this is test-mode only; we want to validate the workflow with merchants before considering live rails.”

## Demo narration note
Do not claim both hosted payments arrived through signed webhooks. Only one currently has a verified webhook record. Do not claim that reconciliation has run until a hosted reconciliation run is visible in the dashboard and database.
