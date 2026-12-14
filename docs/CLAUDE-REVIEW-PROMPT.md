# Independent PAYBRIDGE review — read-only

Review the current `main` branch at HEAD. Do not modify files, create commits, deploy, or change Supabase/Cloudflare resources.

Act as a skeptical Zura Hack fintech/payments judge and a senior engineer. Re-run the available checks where possible and inspect the actual code, not just the README.

## Review areas
1. **Repository identity and product clarity:** Is the README/package identity accurate? Does the product description distinguish the merchant payment-collection and verification workflow from simulated personal tools?
2. **Cloudflare release:** Determine whether the deployed `paybridge` Worker can be tied to this exact Git commit. Distinguish a Wrangler deployment from a Git-connected Cloudflare Build. Do not infer commit parity from a recent deployment timestamp.
3. **Payment evidence:** Independently inspect the sandbox payment lifecycle, webhook signature handling, provider re-verification, idempotency, ledger posting and reconciliation. Distinguish hosted evidence from unit tests. The documented hosted evidence is 2 paid sandbox intents, 1 processed signature-verified sandbox webhook, 2 posted balanced ledger transactions, and reconciliation evidence of 2 runs / 4 matched items / 0 exceptions. The project owner also reports completing all nine Business UI checks and confirming the Personal sandbox wallet flow works. Treat those UI results as owner-reported, not independent test evidence. Verify all claims if access permits.
4. **Mobile design and accessibility:** Inspect all relevant CSS and components, especially small text, table headers, narrow-screen overflow, touch targets, form inputs, contrast, focus states and navigation. Do not claim visual verification unless you actually render/test at mobile viewport sizes.
5. **Security and boundaries:** Check auth/session handling, RLS, secrets exposure, webhook trust, public endpoint abuse controls and whether any route could falsely mark a payment as paid. Confirm that the app remains sandbox-only.
6. **Functional quality:** Check Personal and Business account separation, distinct `PB-PER-` and `PB-BIZ-` identity models, database-backed Personal sandbox operations, ledger-backed Business balance, navigation, dead buttons, forms, payment requests, receipts and error states. Clearly identify simulations and unsupported rails.
7. **Pitch and demo:** Evaluate the problem statement, target customer, differentiator, proof, 90-second demo sequence and unsupported claims. Be strict about traction, integrations and real-money capability.

## Pitch to evaluate
PAYBRIDGE helps businesses collect payments and verify what actually happened, with a clear record from payment request to provider confirmation to balanced ledger entry. The demo workflow is: create a payment request → hosted Paystack sandbox checkout → authenticated webhook → provider API re-verification → balanced double-entry ledger posting.

## Required output
- Overall score out of 100, with category breakdown and rationale.
- Verdict: not ready / submittable / competitive.
- P0/P1/P2 findings with file paths and line numbers.
- Exact commands and results for checks you ran.
- What was actually verified in the hosted sandbox vs merely inferred or unit-tested; distinguish owner-run UI checks from independent verification.
- Cloudflare deployment commit-parity status.
- Mobile viewport/device evidence (or state that it was not visually tested).
- Pitch critique and a stronger, evidence-based 30-second pitch.
- Top five fixes ranked by impact.

Do not inflate the score for documentation changes. Do not treat unrun negative payment cases as passed. Do not edit or deploy anything.
