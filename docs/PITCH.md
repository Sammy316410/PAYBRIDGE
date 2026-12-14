# PAYBRIDGE — hackathon pitch

## Tagline
**Don't trust the screenshot. Verify the payment.**

## 30-second pitch
When a customer says “I've paid”, a merchant needs more than a screenshot or a success page. PAYBRIDGE gives businesses one workspace to create payment requests, confirm payment directly with the provider, and trace verified transactions into a balanced ledger. In this prototype, customers check out through Paystack's hosted sandbox; PAYBRIDGE verifies the provider's transaction details before posting the journal. The result is a clearer payment trail for the merchant. Today, the business payment flow is sandbox-only, while Personal wallet and transfer features are simulations.

## Who we are building for
**Initial target user:** a Nigerian small-business merchant who receives payment claims through chat, transfer alerts or screenshots and needs a dependable way to confirm what was actually received.

This is a target-user hypothesis, not a claim that merchant interviews or customer validation have already happened. We will validate it through direct merchant conversations.

## The problem
A screenshot, customer-submitted receipt or browser redirect is not authoritative proof that the provider received the expected payment. Merchants need to connect the payment request to the provider's actual transaction, then keep a traceable record of the outcome.

## How PAYBRIDGE works
1. A Business user creates a payment request with a unique reference.
2. The customer checks out through Paystack's hosted sandbox checkout.
3. PAYBRIDGE authenticates the provider webhook and independently verifies the transaction with Paystack's API.
4. The backend checks the exact reference, currency and amount in minor units.
5. Only an accepted provider verification can trigger the atomic double-entry ledger posting.
6. The merchant can inspect payment activity, ledger entries and reconciliation results in one workspace.

PAYBRIDGE does not replace Paystack. Paystack provides the payment rails; PAYBRIDGE demonstrates the merchant-side request, verification and accounting workflow around them.

## Why not just use the Paystack dashboard?
The Paystack dashboard remains the source for Paystack-side transaction information. PAYBRIDGE's prototype focuses on bringing a merchant's payment request, provider verification result, ledger journal and reconciliation evidence together in the merchant's own workflow. It is a complementary operations and traceability layer, not a replacement payment processor.

## What is working in this prototype
- Separate Personal and Business account experiences.
- Business payment requests and hosted Paystack sandbox checkout.
- Server-side provider verification of reference, currency and exact amount.
- Signed webhook intake and duplicate-event protection.
- Atomic double-entry ledger posting for verified sandbox payments.
- Business ledger and reconciliation views.

## Honest scope and evidence
- Paystack checkout and provider-backed payment confirmation are sandbox-only.
- Personal balances, transfers, gift cards and utility flows are simulations; they do not move funds.
- A read-only hosted audit on 2026-12-14 found **4 paid sandbox intents**, all linked to ledger transactions; **3 processed signature-verified charge.success webhooks**; and **11 posted ledger transactions**, all balanced across 22 entries.
- Latest completed reconciliation run `e784e623-45ce-4afb-807d-3088cab49d4b` (2026-12-14 10:35:13 UTC): **4 items, 4 matched, 0 exceptions**, covering all 4 currently paid sandbox intents.
- The invalid-signature 401 and unpaid-checkout results remain owner-reported. A valid signed duplicate webhook replay, hosted amount/currency mismatch, provider timeout/recovery and ledger-mutation rejection remain unverified.
- Documentation PR #21 was merged to main as 3a3a108; its Build check passed dependency installation, Deno Edge Function type-checking, npm test and npm run build. The PR was documentation-only.
- Latest main commit `7ee906f81f09ab9c6cdab719f7769b134f27e79f` passed Build check #648 and Cloudflare deploy #47. The build passed `npm ci`, Deno Edge Function type-checking, `npm test`, and `npm run build`. Deploy #47 checked out that exact commit, embedded `GITHUB_SHA` in `dist/build-info.json`, and deployed Cloudflare version #88 (`b8e2ea72-a24f-40fa-a6c0-d3e8d3518eaa`), which Cloudflare reports at 100% production traffic.
- No live payouts, settlement, FX conversion, custody or blockchain-verified crypto payments are available. PAYBRIDGE is not presented as a licensed or production-ready financial service.

## One consistent 90-second demo
1. **Problem (10s):** “A customer says they've paid and sends a screenshot. How does a business know?”
2. **Request (15s):** Show the Business dashboard and one prepared payment request with its unique reference.
3. **Provider verification (20s):** Show the hosted Paystack sandbox result and the provider-verified status for a completed sandbox payment. Explain that the backend checks reference, currency and exact amount before accepting it.
4. **Ledger (15s):** Open the merchant ledger and show the posted journal with equal debit and credit totals.
5. **Reconciliation (10s):** Show the latest reconciliation result: 4 items matched, 0 exceptions.
6. **Scope (10s):** Briefly show Personal and clearly label its wallet and transfer features as simulations.
7. **Close (10s):** “PAYBRIDGE helps merchants verify the payment, then trace the record. This is a sandbox prototype, and our next step is validating the workflow with merchants.”

Do not create a new payment during the demo unless the network and sandbox checkout have already been rehearsed on the recording device. If the live checkout is unreliable, use the prepared completed sandbox request and show the verification and ledger evidence. Do not claim an endpoint replay or hosted negative test has passed unless it has been run and recorded.

## Judge Q&A

**Is PAYBRIDGE a payment processor?**  
No. The current prototype uses Paystack's hosted sandbox checkout. PAYBRIDGE demonstrates the merchant-side request, verification, ledger and reconciliation workflow.

**How do you know a payment is real?**  
The backend does not trust the browser redirect or a customer screenshot. It checks the provider's authoritative verification response and requires the reference, currency and exact minor-unit amount to match before ledger posting.

**What happens when the amount or currency is wrong?**  
The verification is rejected and a provider-success response with a mismatch is routed to review, not paid. This routing is covered by automated unit tests; hosted mismatch behaviour remains to be verified.

**Why not use the Paystack dashboard?**  
The dashboard provides Paystack-side transaction information. PAYBRIDGE demonstrates how a merchant can connect a request, provider verification, accounting journal and reconciliation trail in one merchant workflow.

**Can customers use it with real money today?**  
No. The payment flow is sandbox-only. Personal money movement is simulated. We are not claiming live settlement, custody, licensing or production readiness.

**Have merchants validated the idea?**  
Not yet. Nigerian small-business merchants are our initial target users; direct conversations and workflow validation are a next step, not a completed result.
