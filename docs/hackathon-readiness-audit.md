# PAYBRIDGE hackathon readiness audit

## Verified repository state at audit start
- Vite + React frontend; Node test runner; npm test and npm run build scripts.
- Supabase project reports ACTIVE_HEALTHY.
- Deployed functions include merchant sandbox verification, Paystack checkout/verification, signed webhook ingestion/processing and reconciliation.
- Existing automated tests cover payment verification, provider contracts, ledger contracts, Paystack adapter and reconciliation contracts.
- Existing database contains merchant profiles, payment requests/events, provider payment intents, ledger tables, webhook inbox and reconciliation tables.

## Findings and caveats
1. Transfers and gift-card orders in the wallet UI are local React-state demo records. They do not debit/credit a durable wallet or contact a bank/supplier.
2. The public demo data and crypto verifier are simulations. The crypto verifier validates supplied fields and does not query a blockchain.
3. Paystack is test-mode only. A prior user-reported checkout test is not a substitute for repeating end-to-end webhook and ledger verification.
4. The browser auth helper stores short-lived tokens in sessionStorage. Acceptable only as a clearly disclosed hackathon limitation; production needs a reviewed session architecture.
5. Supabase reports leaked-password protection disabled. It is an Auth configuration warning and currently unavailable under the project's plan.
6. RLS-without-policy lints on internal ledger/webhook tables are not automatically public exposures: the schema migrations also revoke browser-role table privileges. Keep those tables server-only; verify grants before changing policies.
7. Several edge functions have platform JWT verification disabled; user-facing functions wrap handlers with withSupabase({ auth: "user" }), while webhook and internal processor endpoints use their own secret/signature controls. Preserve these independent controls and test them.
8. PGAN, global KYC, payment PIN, production fraud scoring and location-aware FX are not live features. The Trust Centre added for the hackathon is an explicit simulation and policy preview.
9. Do not deploy unreviewed database migrations to production or enable real-money functionality for the hackathon.

## Latest automated validation\n- GitHub Actions run 112: `npm test` passed (41 tests) and `npm run build` passed after correcting the new PGAN assertion.\n- Supabase critical security findings: none reported.\n- Read-only privilege check: anon/authenticated roles have no SELECT/INSERT/UPDATE privileges on the internal ledger, payment-intent, webhook-inbox or reconciliation tables.\n- Supabase warning remains: leaked-password protection is disabled.\n\n## Acceptance checks before submission
- [ ] npm test passes.
- [ ] npm run build passes.
- [ ] GitHub Actions runs on the hackathon branch.
- [ ] Public demo clearly distinguishes sample payment activity from spendable balances.
- [ ] Account menu opens the Trust Centre on desktop and mobile.
- [ ] Country selector shows distinct Nigeria, Ghana and US KYC previews.
- [ ] Demo KYC never requests real identity numbers or biometrics.
- [ ] Security toggles are labelled as previews, not live controls.
- [ ] Transfer/gift-card receipts clearly state that no money moved and no redeemable code was issued.
- [ ] Paystack sandbox checkout, provider verification, signed webhook, duplicate-event handling and ledger posting are manually checked end-to-end.
- [ ] Production limitations and partner/regulatory dependencies are disclosed in the pitch.

## Production blockers (not hackathon-demo blockers)
Authorised banking/payment partners; local KYC/KYB providers; secure server-side PGAN issuance; production session management; payment PIN verification and recovery; fraud/risk operations; FX provider and explicit conversion; real transfer and payout rails; external security assessment; legal/regulatory approvals.
