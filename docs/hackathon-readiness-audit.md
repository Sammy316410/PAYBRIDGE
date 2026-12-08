# PAYBRIDGE hackathon readiness audit

## Verified repository state
- Vite + React frontend; Node test runner; `npm test` and `npm run build` scripts.
- Supabase project reports `ACTIVE_HEALTHY`.
- Eight deployed Supabase Edge Functions are active: merchant sandbox verification, Paystack checkout/verification, signed webhook ingestion/processing and reconciliation.
- Automated tests cover payment verification, provider contracts, ledger contracts, Paystack adapter, reconciliation contracts and global-profile display logic.
- Existing database contains merchant profiles, payment requests/events, provider payment intents, ledger tables, webhook inbox and reconciliation tables.

## Findings and caveats
1. Transfers and gift-card orders in the wallet UI are local React-state demo records. They do not debit/credit a durable wallet or contact a bank/supplier.
2. The public demo data and crypto verifier are simulations. The verifier checks supplied fields and does not query a blockchain.
3. Paystack is test-mode only. A prior user-reported checkout test is not a substitute for repeating end-to-end webhook and ledger verification.
4. The browser auth helper stores short-lived tokens in `sessionStorage`. Treat this as a hackathon limitation; production needs a reviewed session architecture.
5. Supabase reports leaked-password protection disabled. It is an Auth configuration warning and is currently unavailable under the project's plan.
6. Supabase currently reports 11 informational RLS-enabled/no-policy notices on internal ledger, payment-intent, webhook and reconciliation tables, plus the leaked-password warning. These notices are not, by themselves, proof of public exposure. The earlier read-only privilege check found no anon/authenticated SELECT/INSERT/UPDATE privileges on the internal ledger, payment-intent, webhook-inbox or reconciliation tables. Keep these tables server-only and verify grants before changing policies.
7. Several Edge Functions have platform JWT verification disabled; user-facing functions wrap handlers with `withSupabase({ auth: "user" })`, while webhook and internal processor endpoints use their own secret/signature controls. Preserve these independent controls and test them.
8. PGAN, global KYC, payment PIN, production fraud scoring and location-aware FX are not live features. The Trust Centre is a policy preview and simulation.
9. Do not deploy unreviewed database migrations to production or enable real-money functionality for the hackathon.

## Verification refresh — 8 December 2026
- GitHub Actions run 119 completed successfully on `hackathon-financial-app-demo`: dependency installation, `npm test`, and `npm run build` all passed.
- Supabase project status is `ACTIVE_HEALTHY`; all eight listed Edge Functions are `ACTIVE`.
- Cloudflare reports the `paybridge` Worker production deployment routing 100% of traffic to version 6. Version metadata confirms static assets are served with single-page-app fallback. This confirms a live Worker deployment, but does not independently prove that its built assets correspond to the latest GitHub branch commit.
- Source review of `src/WalletFlows.jsx` confirms transfer receipts say no money moved and no bank/wallet was contacted; gift-card receipts say no redeemable code was issued and no supplier was charged. The records are local demo records.
- A direct browser/network smoke test could not be completed from this environment. The public Worker URL did not resolve through the available web/network access, so mobile rendering and live public reachability remain unverified.
- Current Supabase security advisory output contains informational RLS notices and the leaked-password-protection warning described above; no critical finding was returned in that advisory response.

## Acceptance checks before submission
- [x] `npm test` passes in GitHub Actions.
- [x] `npm run build` passes in GitHub Actions.
- [x] GitHub Actions runs successfully on the hackathon branch.
- [ ] Public demo clearly distinguishes sample payment activity from spendable balances on the rendered page.
- [ ] Account menu opens the Trust Centre on desktop and mobile.
- [ ] Country selector shows distinct Nigeria, Ghana and US KYC previews in the rendered page.
- [ ] Demo KYC never requests real identity numbers or biometrics; verify during the UI walkthrough.
- [ ] Security toggles are labelled as previews, not live controls; verify during the UI walkthrough.
- [x] Transfer/gift-card receipt source clearly states no money moved and no redeemable gift-card code was issued.
- [ ] Paystack sandbox checkout, provider verification, signed webhook, duplicate-event handling and ledger posting are manually checked end-to-end.
- [ ] Confirm the Cloudflare-served assets correspond to the latest hackathon branch build.
- [ ] Production limitations and partner/regulatory dependencies are disclosed in the pitch.

## Production blockers (not hackathon-demo blockers)
Authorised banking/payment partners; local KYC/KYB providers; secure server-side PGAN issuance; production session management; payment PIN verification and recovery; fraud/risk operations; FX provider and explicit conversion; real transfer and payout rails; external security assessment; legal/regulatory approvals.

## Transfer-route demo update — 8 December 2026
- The wallet transfer entry now presents two separate routes: **To PAYBRIDGE** (global PGAN lookup) and **To Other Banks** (domestic-only bank simulation).
- The demo has one fixed sample PGAN and a single sample recipient. This is a fixture, not a live global directory or account lookup service.
- The local-bank picker contains illustrative Nigerian and US bank options only. It is explicitly labelled incomplete and is not connected to a bank directory, account-name enquiry, ACH, NIBSS or any payout provider. It must not be represented as complete bank coverage.
- Nigeria and US local-bank paths are separate. Cross-border bank payouts are not included.
- Transfer completion creates a local activity/receipt record only. It does not debit a balance, contact a bank, or settle funds.
- Input validation checks the demo PGAN/account/routing formats. It does not establish account ownership or verify an actual bank account.
- Before submission, test the two routes with the supplied fictional values, check the invalid-input paths, confirm the review screen and verify the demo-only receipt language. Do not enter real account or routing details.
