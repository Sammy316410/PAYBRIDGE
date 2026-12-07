# PAYBRIDGE

**Payment requests and payment verification, made clear.**

PAYBRIDGE is a hackathon prototype for ordinary merchants who need a clear, auditable way to create digital-asset payment requests and reconcile incoming payment events across supported networks.

## Current build status

The current prototype includes:
- A public interactive sandbox demo with fictional sample requests and local-only simulated scenarios.
- Merchant registration and sign-in through Supabase Auth.
- A persistent merchant workspace for creating and listing payment requests.
- A server-side sandbox verifier that checks submitted event fields against a merchant-owned request and stores an audit event.
- Row-level security and restricted database permissions so browser clients cannot set payment status or write verification events directly.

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
4. The server validates the supplied fields against the saved request.
5. The server records the event and updates the request status.
6. The dashboard displays the verification result.

## Backend

PAYBRIDGE has a dedicated Supabase project in the EU West region. The current schema contains merchant profiles, payment requests, payment events, webhook endpoints, and webhook delivery records.

- Project reference: `rlksruiwklwgrekcsngx`
- SQL schema snapshot: `supabase/schema.sql`
- Edge Function source: `supabase/functions/verify-payment-event/index.ts`
- Deployed function: `verify-payment-event`
- Function authentication: Supabase user JWT validated by `@supabase/server`
- Merchant-owned rows are isolated with RLS.
- Payment status and verification events are server-controlled.
- Browser configuration uses only the publishable key. Never place a Supabase secret key in a `VITE_*` variable.

Copy `.env.example` to `.env.local` and add the project's publishable key before connecting the authenticated merchant workspace. The public demo does not require backend credentials.

**Verification boundary:** the deployed function validates a submitted sandbox event against a saved payment request and records the result. It does not independently query a blockchain, prove a real transfer, custody assets, or move funds. Transaction hashes in this prototype are test payloads, not proof of settlement.

**Session note:** the current Vite prototype keeps the short-lived auth session in tab-scoped `sessionStorage`. Treat this as a hackathon implementation, not a production-ready session design; a production release needs a formal security review and a supported server-managed session approach.

## Verification status

- Automated verifier tests and production build: passing in GitHub Actions.
- Supabase project health/security/performance checks: no findings currently reported.
- Database permission checks: merchants cannot update request status, read/write payment events, read webhook deliveries, or read webhook secret hashes.
- End-to-end merchant test: **not yet completed**. It requires a real test account created through the signup screen and a manual sandbox run. See `docs/merchant-flow-test-plan.md`.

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
- [ ] End-to-end merchant flow test
- [ ] Production-grade session architecture and security review
- [ ] Public deployment and recorded demo
