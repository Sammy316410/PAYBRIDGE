# PAYBRIDGE — sandbox E2E and submission test plan

Last updated: 2026-12-14

This plan records observed evidence separately from code-level coverage and owner-reported checks. All payment tests described here are sandbox-only. No real funds should be sent or received.

## Verified / reported results

| Area | Status | Evidence and limits |
|---|---|---|
| Invalid webhook signature | Passed (owner-run) | Hosted webhook returned HTTP 401 with `invalid_webhook_signature` for an invalid signature. |
| Duplicate event storage | Passed at database level | Unique constraint covers `provider_code`, `environment` and `provider_event_id`. Repeated test insert retained one row; temporary test row was removed. A valid signed replay through the deployed HTTP endpoint is still outstanding. |
| Amount mismatch | Automated coverage reported passing | The latest documented PR-head Build check reports 87 passing tests. Underpayment and overpayment cases were seen in the broader verification suite, including simulated crypto-verification coverage. Paystack verification has an underpayment test and exact amount equality in code; a dedicated Paystack overpayment test is still needed. |
| Hosted reconciliation | Passed (owner-run; independently reported in audit) | Latest batch reported 2 matched and 0 exceptions. Audit reported 2 runs, 4 items, all matched. |
| Retry scheduler | Invocation evidence verified in audit | Supabase logs showed 55 POST calls to `process-paystack-webhook` between 09:00 and 13:30 UTC at five-minute intervals, all HTTP 200. This demonstrates successful processor invocations, not every retry/recovery scenario. |
| Ledger integrity | Passed in audit | Audit found 2 transactions and 4 entries, with no unbalanced transaction. |
| Personal wallet UI | Owner-reported pass | Project owner reports the Personal sandbox wallet flow works. This does not independently verify every edge case or production-money capability. |
| Business journey UI | Owner-reported pass | Project owner confirms all nine Business checks passed, including sandbox checkout, payment verification, ledger balance update and persistence after refresh. Independent visual review remains outstanding. |
| Mobile layout | Owner-reported pass | Owner reports Personal and Business screens work on mobile. Independent visual review remains outstanding. |
| CI on prior baseline | Passed | Build check, Cloudflare deployment and Supabase database regression runs succeeded for commit `8f55f8b6190ebaa7ecce170ff15914018482076d`. |
| CI on documentation update | Pending | This documentation refresh must pass the Build check and selected Cloudflare deployment workflow before merge. |

## Remaining checks before submission

- [ ] Run a valid signed webhook replay using Paystack's sandbox dashboard or another approved sandbox replay mechanism. Confirm the endpoint acknowledges the duplicate and no second ledger transaction is created. Do not expose or paste signing secrets.
- [ ] Add a dedicated Paystack overpayment automated test (expected amount versus a larger provider amount) and confirm it is rejected without ledger posting.
- [ ] Review current Personal and Business mobile screenshots for layout, hierarchy, overflow and visible placeholder controls; owner-run functional checks are not a substitute for independent visual QA.
- [ ] Confirm the latest GitHub Build check and Cloudflare deployment workflow runs complete successfully for the final documentation commit. The legacy Vercel status context may remain failed and is not the selected deployment target; report it separately rather than claiming every status context is green.
- [ ] Rehearse the 90-second demo and ensure each screen and claim matches the deployed sandbox.
- [ ] Keep the product boundary explicit: Personal money movement is simulated; Paystack checkout is sandbox-only; no live payouts, settlement, FX, custody or blockchain-verified crypto payments are available.

## 90-second demo sequence

1. Open the Business sign-in and dashboard.
2. Create a small sandbox payment request and show its unique reference.
3. Complete the hosted Paystack test checkout.
4. Return to PAYBRIDGE and show provider verification.
5. Open Reconciliation and show the latest successful batch (2 matched, 0 exceptions).
6. Open Ledger and show the posted journal with equal debit and credit totals.
7. Briefly show the Personal preview and clearly identify its balance and money-movement actions as simulations.
8. Close by stating that PAYBRIDGE is a sandbox prototype, not a live financial service.

## Evidence language

Use “verified” only for checks with observed endpoint, database, log or CI evidence. Attribute owner-run UI checks to the project owner. Do not claim a valid signed endpoint replay is complete until the deployed endpoint has actually been replayed and the ledger checked afterward.
