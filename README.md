# PAYBRIDGE

**Payment requests and payment verification, made clear.**

PAYBRIDGE is a hackathon prototype for ordinary merchants who need a clear, auditable way to create digital-asset payment requests and reconcile incoming payment events across supported networks.

## Latest demo release

The current interface opens with a seller-first payment collection workspace. The existing merchant tools remain available through **All features**, so the updated home screen does not replace the original workflows.

The interface distinguishes fictional demo activity from Paystack test-mode verification. Simulated activity is not settlement, no live funds are moved, and demo balances or receipts must not be treated as spendable money or proof of payment.

PR #3 is the active review branch. Its automated application and isolated database checks pass on the latest source changes. The hosted signed-webhook delivery path and final manual merchant/mobile checks remain outstanding. Do not treat this branch as deployed or merged.

## Current build status

The current prototype includes:
- A public interactive sandbox demo with fictional sample requests and local-only simulated scenarios.
- An Identity & Security Centre preview with country-specific KYC journeys for Nigeria, Ghana and the United States, a demo-only global account identifier, and clearly labelled security-control previews.
- Merchant registration and sign-in through Supabase Auth.
- A persistent merchant workspace for creating and listing payment requests.
- A server-side sandbox payload recorder that checks submitted fields against a merchant-owned request, stores an audit event and always leaves the request unverified pending independent chain evidence.
- A Paystack test-mode fiat checkout path for NGN, USD, GHS, KES and ZAR, with server-side initialization, idempotency, hosted checkout and provider API verification.
- A signed Paystack webhook receiver using raw-body HMAC verification, a durable deduplicated inbox, background processing, bounded retries (maximum eight attempts) and manual-review flags for refund events.
- A sandbox-only Paystack reconciliation worker that compares local intents with provider-side verification and any linked posted ledger transaction, persisting immutable findings.
- Atomic double-entry ledger posting for newly verified Paystack sandbox payments, linked to both callback verification and signed-webhook processing.
- A Business-account-only reconciliation dashboard and offset-paginated sandbox reconciliation endpoint.
- A seller-first payment collection workspace, with the original feature set retained under **All features**.

The public demo is intentionally separate from the authenticated merchant workspace. Demo activity is held in browser memory and is not persisted to the database. Authenticated merchant requests and sandbox verification events are persisted in Supabase.

## Product principles

- A payment is not marked paid just because a customer says they sent it.
- Every request has a unique reference and an explicit lifecycle.
- Amount, asset, network, destination and payment reference must match before a submitted event can be accepted.
- Duplicate, underpaid, overpaid, expired and failed cases must be visible.
- Never represent simulated activity as a real blockchain confirmation.

## MVP workflow

1. Merchant creates a payment request.
2. PAYBRIDGE stores the request and generates a unique reference.
3. A sandbox payment event is submitted for that request.
4. The server compares the supplied fields against the saved request.
5. The server records the payload as an unverified sandbox observation; a matching payload is not on-chain proof and never marks the request paid.
6. The dashboard displays the review result. Independent chain verification is not implemented.

## Backend

PAYBRIDGE has a dedicated Supabase project in the EU West region. The current schema contains merchant profiles, payment requests, payment events, webhook endpoints, and webhook delivery records.

- Project reference: `rlksruiwklwgrekcsngx`
- SQL schema snapshot: `supabase/schema.sql`
- Edge Function source: `supabase/functions/verify-payment-event/index.ts`
- Deployed function: `verify-payment-event`
- Function authentication: Supabase user JWT validated by `@supabase/server`
- Merchant-owned rows are isolated with RLS. Payment-request and webhook-endpoint access is additionally restricted to Business profiles.
- Payment status and verification events are server-controlled.
- Fiat checkout uses dedicated authenticated Edge Functions: `create-fiat-checkout`, `verify-fiat-checkout` and `list-fiat-intents`.
- Paystack secret credentials are read only from Supabase Edge Function secrets; the deployed functions reject non-test keys.
- Paystack webhook events are persisted before acknowledgement; only signed test-mode events are accepted, and charge-success events are verified again against Paystack's API before marking an intent paid.
- Browser configuration uses only the publishable key. Never place a Supabase secret key in a `VITE_*` variable.

Copy `.env.example` to `.env.local` and add the project's publishable key before connecting the authenticated merchant workspace. The public demo does not require backend credentials.

**Verification boundary:** the crypto path only compares merchant-submitted sandbox payloads with a saved request. It does not independently query a blockchain, and even a matching payload remains in review; the two legacy crypto observations previously marked verified were reclassified to review in the hosted database, with audit reasons recorded. The fiat path independently verifies Paystack test transactions against the provider API and checks the exact reference, currency and minor-unit amount. Neither path processes live funds, provides custody, converts currencies or performs settlement. Transaction hashes in the crypto prototype are test payloads, not proof of settlement. Refund webhooks are flagged for manual ledger review; automatic ledger reversal is not implemented.

**Session note:** the current Vite prototype keeps the short-lived auth session in tab-scoped `sessionStorage`. Treat this as a hackathon implementation, not a production-ready session design; a production release needs a formal security review and a supported server-managed session approach.

## Verification status

- Latest application/webhook source commit: `be99e3372cf4e35f7b2838bec0e260f5df76f452`. Latest branch head: `b1db02f576b417a2a30ea71d3b6a9d0b1c11511a`. The latest branch-head CI run passed Deno Edge Function type checks, all 72 Node tests, and the Vite production build. The isolated ledger database/pgTAP workflow passed on the webhook-hardening source commit, and the account-identity database/pgTAP workflow passed on the preceding branch commit. The latest branch changes also reclassify two legacy crypto observations as review and remove inert dashboard controls.
- Hosted Supabase read-only checks confirm one paid sandbox intent, one posted ledger transaction and two ledger entries. The ledger transaction is balanced. The webhook inbox currently contains zero events, so signed webhook receipt, processing and replay have not been demonstrated against the hosted endpoint.
- The command-centre branch adds a processor-side defense-in-depth check before terminal-state handling: inbox rows are ignored unless `signature_verified = true`. This source change is not yet deployed to the hosted Supabase function; the deployed processor remains version 7 until an explicitly approved sandbox deployment.
- Eleven tables with RLS enabled have no policies, but the inspected grants show only `service_role` and `postgres` access on those tables; no `anon` or `authenticated` table grants were found. Payment requests and webhook endpoints have Business-owner policies for authenticated users.
- Leaked-password protection remains disabled because it is a project-level Auth feature unavailable on the current plan. Session tokens remain in tab-scoped `sessionStorage`; this is a hackathon prototype, not production-ready.
- Hosted sandbox payment verification and ledger posting have evidence, but hosted signed-webhook delivery and webhook-driven ledger posting remain unverified. No live funds are involved. Keep the branch unmerged and do not deploy the processor change until the remaining sandbox checks and release review are complete. See `docs/phase-4-paystack-sandbox.md` and `docs/merchant-flow-test-plan.md`.

## Development

Run `npm install`, then `npm run dev`.

## Milestones

- [x] Product scope and sandbox boundaries
- [x] Interactive React dashboard scaffold
- [x] Request creation, search, filters and details view
- [x] Sandbox verification scenario UI
- [x] Deterministic sandbox verification engine and automated tests
- [x] Dedicated Supabase project and PostgreSQL schema
- [x] Row-level security and least-privilege merchant permissions
- [x] Server-side sandbox verification Edge Function
- [x] Frontend API helpers for persistent requests and verification
- [x] Public interactive sandbox demo (no signup required)
- [x] Merchant registration/sign-in UI and session handling
- [x] Persistent dashboard request loading and creation
- [x] Sandbox verification wired to the deployed Edge Function
- [x] Paystack test-mode checkout and provider verification Edge Functions deployed
- [x] Signed Paystack webhook receiver and internal retry processor deployed
- [x] Durable webhook retry metadata applied to Supabase
- [x] Reconciliation run/finding/resolution schema applied to Supabase
- [x] Sandbox Paystack reconciliation worker deployed (manual invocation; not yet end-to-end tested)
- [x] Merchant reconciliation endpoint and dashboard view deployed (source changes in PR #3 add offset pagination)
- [x] Merchant dashboard fiat checkout form and callback verification wired
- [x] Country-specific identity and security demo centre
- [x] Shared country/currency policy module and automated tests
- [x] Seller-first payment collection workspace added while retaining the original tools
- [ ] Configure Paystack test API key and webhook signing secret, then complete hosted-checkout and webhook end-to-end tests
- [x] Durable webhook retries now stop after eight attempts; unmatched events no longer retry forever
- [ ] Configure a scheduled reconciliation sweep and exercise paginated batches
- [ ] End-to-end merchant flow test
- [ ] Production-grade session architecture and security review
- [ ] Public deployment and recorded demo
