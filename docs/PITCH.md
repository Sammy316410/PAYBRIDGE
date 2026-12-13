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
5. The verified payment is posted to a balanced double-entry ledger, which the Business dashboard can display as read-only journal lines.

PAYBRIDGE does not replace Paystack. In this prototype, Paystack remains the payment provider; PAYBRIDGE brings the request, verification and ledger evidence together in the merchant workspace.

## Dual-account experience
- **Personal:** a separate account and consumer-style preview. Wallet balances, transfers, gift cards and utility actions are simulations; they do not move funds.
- **Business:** a separate merchant workspace with payment requests, hosted Paystack sandbox checkout, provider verification, reconciliation tools and a read-only ledger view.

## Demo boundaries and evidence
- Paystack checkout and the recorded payment lifecycle are sandbox-only.
- Personal transfers, wallet balances, gift cards and utility flows are simulations.
- The provider-backed transfer fixture is restricted to the Business-side demo route.
- No live bank transfers, settlement, FX, custody, or blockchain-verified crypto payments are available.
- Hosted evidence includes two paid sandbox intents and two posted balanced ledger transactions. One payment has a processed webhook with a verified signature; the other paid intent was completed through the manual provider-verification path and does not have a webhook row.
- Hosted reconciliation has now run successfully: the latest reported batch matched 2 items with 0 exceptions. A subsequent audit also reported 2 runs and 4 items, all matched.
- The deployed retry scheduler is configured for a five-minute cadence. Supabase function logs showed 55 POST calls to the retry processor between 09:00 and 13:30 UTC, all returning HTTP 200. This is evidence that the processor was invoked successfully; it is not a claim that every possible retry/recovery scenario has been exercised.
- An invalid webhook signature was submitted against the hosted webhook endpoint and returned HTTP 401 with `invalid_webhook_signature`.
- Duplicate inbox protection is enforced by a unique constraint on provider, environment and provider event ID. A database-level duplicate insert test retained one row and the test row was cleaned up. A valid signed webhook replay against the live endpoint has not yet been verified.
- An owner-run unpaid-checkout test returned unsuccessful, left the payment awaiting on the dashboard, and created no ledger transaction. This is evidence for that observed unpaid case, not the entire failure matrix.
- The final-audit branch adds dedicated Paystack negative-verification tests for overpayment, underpayment, reference/currency mismatch, non-success provider states, and status transitions. GitHub Actions Build check on PR #14 commit `f77405074aaf64f534863c2aa22ec0f6e9de24b3` passed all 84 automated tests, Deno Edge Function type-checking, and the production build. These are automated checks, not a substitute for hosted provider replay/mismatch/timeout tests.
- On current `main` commit `544d7ea7a3131a43dfed13b9008ac2cafccf9fad`, GitHub Actions Build check passed, including `deno check`, `npm test`, and `npm run build`; the Cloudflare deployment workflow also completed successfully. The combined status still reports a failed legacy Vercel check, which is not the deployment target and must not be described as an all-checks-green result.
- Mobile layout has been reviewed by the project owner and reported working; an independent visual design review has not yet been completed.

## Suggested 90-second demo
1. Open the Business sign-in and dashboard.
2. Create a small sandbox payment request and show its unique reference.
3. Open the hosted Paystack test checkout and complete the sandbox flow.
4. Return to PAYBRIDGE and show the provider-verified payment status.
5. Open **Reconciliation** and show the latest successful batch result (2 matched, 0 exceptions).
6. Open **Ledger** in the Business sidebar. Show the journal lines and equal debit/credit totals for a posted transaction.
7. Briefly show the separate Personal preview, clearly identifying its wallet and transfer actions as simulations.
8. Close by stating that this is a sandbox prototype, not a live financial service.

## 30-second spoken pitch
“When a customer says ‘I've paid’, a business needs more than a screenshot or a success page. PAYBRIDGE connects the payment request to provider verification, reconciliation and a balanced ledger in one merchant workspace. A business creates a request, the customer checks out through Paystack's hosted sandbox, and PAYBRIDGE verifies the provider's confirmation before posting the journal. We have demonstrated hosted sandbox payments, balanced ledger entries, a successful reconciliation batch and a scheduled retry processor. Today this is test-mode only; we want to validate the workflow with merchants before considering live payment rails.”

## Demo narration note
Do not claim both hosted payments arrived through signed webhooks. Only one currently has a verified webhook record. Do not claim valid signed endpoint replay is complete. Describe duplicate protection as database-enforced unless an endpoint-level replay is demonstrated. Describe the retry scheduler as observed through successful processor invocations, not as proof that every retry/recovery case has been tested. Keep Personal money movement clearly labelled as simulated. Do not describe PAYBRIDGE as a live payment gateway or claim it is licensed for real-money services.
