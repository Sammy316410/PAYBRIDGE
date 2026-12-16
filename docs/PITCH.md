# PAYBRIDGE — Zura Hack submission pitch

## Tagline
**Don't trust the screenshot. Verify the payment.**

## 30-second pitch
A customer says, “I've paid.” The merchant still has to establish whether the money actually arrived before releasing the goods. PAYBRIDGE gives a business one workspace to create a payment request, verify the provider's transaction server-side, and trace the accepted result into a balanced ledger and reconciliation record. The current demonstration uses Paystack's hosted sandbox checkout; it is a working prototype of the verification and accounting workflow, not a live payment service.

## The problem we are addressing
In a common Nigerian in-store transfer flow, a customer receives the merchant's account number, transfers through a banking app or wallet, then shows a receipt. The merchant checks their own banking app or account notification before handing over the goods.

The important trust boundary is the receiving side: a customer screenshot or success screen is not proof that the merchant's account was credited. The merchant needs reliable confirmation from the receiving bank or an authorised provider, then a way to match that incoming payment to the sale.

This is the problem hypothesis behind PAYBRIDGE. The workflow described above is based on the builder's personal observations of everyday shopping and transfers; it is not presented as formal merchant research or proof that all businesses follow the same process.

## Who we are building for
**Initial target:** Nigerian small and growing merchants that receive digital payments and need clearer payment confirmation and transaction records.

We have not yet conducted formal merchant interviews, measured merchant adoption, or run a live merchant pilot. No customer endorsement or measured business outcome is claimed.

## The one-year vision

**The ambition:** become the merchant-side payment intelligence and reconciliation layer that helps a business know which customer payment arrived, which sale it belongs to, what was actually received, and whether its records balance — across the payment providers the business is authorised to connect.

PAYBRIDGE is not trying to replace banks, wallets or payment processors. The opportunity is to connect their payment evidence to the merchant's day-to-day operations. A merchant should not have to treat a customer screenshot, a voice alert, a bank notification and a sales record as disconnected pieces of information.

### A credible 12-month direction

1. **Prove the foundation:** finish hosted negative-case testing for webhook replay, amount/currency mismatch and timeout recovery; harden authentication and session handling; preserve an auditable ledger and reconciliation trail.
2. **Connect real incoming-payment evidence:** pursue an authorised integration with a Nigerian bank, wallet or payment-data provider that can report credits to a merchant's existing account. Build this only with provider approval, appropriate safeguards and a clearly scoped pilot.
3. **Validate with merchants:** run a small, consent-based pilot with merchants who receive frequent digital payments. Measure confirmation time, unmatched payments, reconciliation effort and exception rates against a documented baseline; publish results only when actually measured.
4. **Expand the merchant operating layer:** based on pilot evidence, add provider-neutral transaction matching, payment-request-to-sale references, exception handling, searchable records and exports that fit merchants' existing workflows.
5. **Expand carefully:** consider additional providers and markets only after reliability, compliance, security and unit economics are understood.

These are future milestones, not current features, signed partnerships or guaranteed outcomes.

### Why this can matter

The defensible value is not another payment button. It is the trusted record between a payment claim and a merchant's books: verified transaction evidence, a sale-linked reference, a balanced accounting entry and a clear exception trail. If PAYBRIDGE can reliably connect those pieces across authorised providers, it can reduce fragmented checking and manual reconciliation. That benefit is a hypothesis to measure in pilots, not an impact claim we make today.

## How the current prototype works
1. A Business account creates a payment request with a unique reference.
2. The customer completes a hosted Paystack sandbox checkout.
3. PAYBRIDGE validates the signed provider webhook and independently checks the transaction with Paystack.
4. The backend checks the exact reference, currency and amount in minor units.
5. Only an accepted provider verification can trigger the atomic double-entry ledger posting.
6. The merchant can inspect payment activity, ledger entries and reconciliation results.

PAYBRIDGE is an operations and traceability layer around the provider flow. It does not replace Paystack or act as a licensed payment processor.

## How this relates to ordinary bank transfers
The observed account-number transfer workflow is an important next integration target, but it is not the same as the current Paystack checkout demo.

To verify a transfer sent from OPay or another banking app into a merchant's existing bank account, PAYBRIDGE would need an authorised bank, account-information or payment-provider integration that can reliably report incoming credits. The current prototype does not connect to merchants' ordinary bank accounts and cannot independently confirm those transfers. We do not imply otherwise.

## Manual workflow versus PAYBRIDGE's current prototype

| Step | Typical manual transfer workflow (observed example) | Current PAYBRIDGE sandbox workflow |
|---|---|---|
| Start | Merchant shares account details; customer initiates a bank/app transfer | Business creates a payment request |
| Evidence | Customer shows a transfer receipt; merchant checks their own account | Customer uses hosted Paystack sandbox checkout |
| Confirmation | Merchant relies on receiving-bank/app confirmation | Server verifies provider reference, amount and currency |
| Record | Merchant may match the incoming credit to the sale manually | Verified sandbox payment is linked to a double-entry ledger record |
| Reconciliation | Often handled in the merchant's existing bank/app or records | Merchant can inspect reconciliation results in PAYBRIDGE |

This is a conceptual workflow comparison, not a measured time-saving or claim that every merchant currently reconciles manually.

## What is implemented
- Separate Personal and Business account experiences.
- Business payment requests and hosted Paystack sandbox checkout.
- Server-side provider verification of reference, currency and exact amount.
- Signed webhook intake and duplicate-event protection.
- Atomic double-entry ledger posting for verified sandbox payments.
- Business ledger and reconciliation views.
- Automated tests for core verification, signature and transfer-orchestration logic.
- Cloudflare deployment triggered from the GitHub main branch.

## Evidence and honest limitations
- The project owner reports that the current deployed Personal and Business journeys work in their manual walkthrough. This is owner-reported UI testing, not independent QA.
- A read-only hosted audit on 2026-12-14 found 4 paid sandbox intents, all linked to ledger transactions; 3 processed signature-verified `charge.success` webhooks; and 11 posted ledger transactions across 22 balanced entries.
- The latest recorded reconciliation run `e784e623-45ce-4afb-807d-3088cab49d4b` completed on 2026-12-14 with 4 items matched and 0 exceptions.
- Automated tests cover important negative-case logic, including signature failures, duplicate/idempotency behaviour, exact amount/currency matching and transfer timeout/recovery paths. The isolated hosted endpoint tests for signed replay, amount/currency mismatch and timeout/recovery have not yet been completed and must not be described as passed.
- Supabase currently reports leaked-password protection disabled. The browser authentication design still uses tab-scoped `sessionStorage`; a production-grade server-managed session redesign remains outstanding.
- No merchant adoption, measured reduction in fraud/disputes, measured time savings or live bank-transfer verification is claimed.
- Paystack checkout and provider-backed transfers are sandbox/test mode only. Personal balances and transfers are simulated ledger activity, not actual banking or movement of funds.
- No live payouts, settlement, custody, FX conversion or blockchain-verified crypto payments are available. PAYBRIDGE is not represented as licensed or production-ready.

## One 90-second demo
1. **Problem (10s):** “A customer says they've paid and shows a receipt. The merchant still needs to know whether the payment actually arrived.”
2. **Request (15s):** Show the Business dashboard and a prepared payment request with its unique reference.
3. **Verification (20s):** Show the completed Paystack sandbox checkout and provider-verified status. Explain the reference, currency and exact amount checks.
4. **Ledger (15s):** Show the posted journal with equal debit and credit totals.
5. **Reconciliation (10s):** Show the latest recorded result: 4 matched, 0 exceptions.
6. **Scope (10s):** Briefly show Personal and clearly state that its balances and transfers are simulations.
7. **Close (10s):** “PAYBRIDGE demonstrates how a business can verify a provider-backed payment and trace it into its records. The next integration is authorised incoming bank-transfer data, followed by real merchant validation.”

Use a prepared completed sandbox request if checkout is unreliable. Do not manufacture a provider response or claim a hosted negative test has passed unless it has been run and recorded.

## Judge Q&A

**Is PAYBRIDGE a payment processor?**  
No. The current prototype uses Paystack's hosted sandbox checkout. PAYBRIDGE demonstrates the merchant-side request, verification, ledger and reconciliation workflow.

**How do you know a payment is genuine?**  
The backend does not trust the browser redirect or a customer screenshot. It checks the provider's authoritative verification response and requires the reference, currency and exact minor-unit amount to match before ledger posting.

**Can PAYBRIDGE verify a normal transfer from OPay or a bank app into a shop's existing account?**  
Not yet. That requires an authorised integration with the receiving bank or a payment provider that can report incoming credits. The current Paystack sandbox checkout is a different payment flow.

**What happens if the amount or currency is wrong?**  
The verification logic rejects a mismatch and prevents it from being treated as paid. The core logic has automated test coverage; the corresponding hosted negative-case scenarios remain outstanding.

**Why not just use the provider dashboard?**  
The provider dashboard shows provider-side transactions. PAYBRIDGE's prototype connects the merchant's payment request, provider verification, accounting journal and reconciliation trail in one merchant workflow.

**Can customers use it with real money today?**  
No. Checkout and provider transfers are sandbox-only. Personal money movement is simulated. There is no live settlement, custody, FX or production bank-transfer integration.

**Have merchants adopted or validated it?**  
We have not yet run a merchant pilot or formal interviews. The initial customer and problem are clearly defined hypotheses informed by the builder's observations, not claimed adoption or measured impact.

**What impact has PAYBRIDGE measured?**  
No real-world fraud reduction, dispute reduction or time saving has been measured. The current evidence is technical sandbox evidence: provider verification, ledger linkage and reconciliation results.

## Stronger judge presentation

### 90-second spoken pitch

"Every day, a merchant can hear 'I've paid' and receive a screenshot. But a screenshot is a claim, not confirmation that the merchant received the exact payment.

PAYBRIDGE is building the merchant-side verification and reconciliation layer between that payment claim and the business record.

In our current prototype, a business creates a payment request. The customer completes a hosted Paystack sandbox checkout. PAYBRIDGE independently verifies the provider transaction, checks the exact reference, currency and amount, processes signed provider events and records the accepted payment in a balanced double-entry ledger. The merchant can then inspect the payment trail and reconciliation result.

That is more than a payment link: it connects provider evidence to an auditable business record.

We are careful about what this demo proves. It is sandbox-only. It does not yet verify ordinary transfers into a merchant's existing bank account, and we have not claimed measured fraud reduction or merchant adoption. Our next proof points are hosted negative-case testing, an authorised incoming-payment integration and a measured merchant pilot.

PAYBRIDGE's principle is simple: don't trust the screenshot. Verify the payment."

### Three things to show, not just tell
1. Create or open a Business payment request and show its unique reference.
2. Show the provider-verified sandbox result and the corresponding balanced ledger transaction.
3. Show reconciliation and explain what an exception means for the merchant's fulfilment decision.

Do not spend the main demo on Personal wallet simulations, crypto payload review, decorative dashboard tiles or unconnected settings.

### Evidence discipline
Use the companion document `docs/JUDGE-EVIDENCE-AND-IMPACT-MEASUREMENT.md` for the feature evidence matrix, honest judge Q&A, pilot metrics and hosted negative-case release gate. Do not quote historical database counts as current results without taking a fresh read-only snapshot.
