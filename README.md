# PAYBRIDGE

**Payment requests and payment verification, made clear.**

PAYBRIDGE is a hackathon prototype for merchants who need a clear, auditable way to create digital-asset payment requests and reconcile incoming payments across supported networks.

## Current build status

The current prototype includes an **interactive, sandbox-only dashboard** with sample payment requests, search and status filters, request creation, request details, and simulated verification scenarios. A deterministic verification module validates amount, asset, network, reference, optional destination, duplicate transaction hashes and request state. Automated tests cover matching and exception cases. It uses local browser storage. It does not move money, connect wallets, custody assets, or verify real on-chain transactions.

## Product principles

- A payment is not marked paid just because a customer says they sent it.
- Every request has a unique reference and an explicit lifecycle.
- Amount, asset, network, destination and transaction reference must match before a payment can be considered verified.
- Duplicate, underpaid, overpaid, expired and failed cases must be visible.
- Never represent simulated activity as a real blockchain confirmation.

## MVP workflow

1. Merchant creates a payment request.
2. PAYBRIDGE generates a unique payment reference.
3. A sandbox payment event is submitted.
4. The deterministic verifier checks the event against the request and reports specific mismatch reasons.
5. The dashboard records a clear result and audit trail.

## Backend

PAYBRIDGE has a dedicated Supabase project in the EU West region. The current schema contains merchant profiles, payment requests, payment events, webhook endpoints, and webhook delivery records.

- Project reference: `rlksruiwklwgrekcsngx`
- SQL schema snapshot: `supabase/schema.sql`
- Edge Function source: `supabase/functions/verify-payment-event/index.ts`
- Deployed function: `verify-payment-event`
- Function authentication: Supabase user JWT validated by `@supabase/server`
- Merchant rows are isolated with RLS. Payment status and verification events are server-controlled.
- Browser configuration uses only the publishable key. Never place a Supabase secret key in a `VITE_*` variable.

Copy `.env.example` to `.env.local` and add the project's publishable key before connecting the authenticated merchant workspace. The public demo mode runs locally in the browser and does not require backend credentials.

**Verification boundary:** the deployed function validates a submitted sandbox event against a payment request and records the result. It does not independently query a blockchain, prove a real transfer, custody assets, or move funds. The hackathon build is intentionally limited to ordinary merchant invoice demos and simulated events.

**Session note:** the current Vite prototype keeps the short-lived auth session in tab-scoped `sessionStorage`. Treat this as a hackathon implementation, not a production-ready session design; a production release needs a formal security review and a supported server-managed session approach.

## Development

Run `npm install`, then `npm run dev`.

## Milestones

- [x] Product scope and sandbox boundaries
- [x] Interactive React dashboard scaffold
- [x] Request creation, search, filters and details view
- [x] Sandbox verification scenario UI
- [x] Deterministic sandbox verification engine (amount, asset, network, reference, destination, duplicate hash and request state)
- [x] Automated verifier tests and CI test command
- [x] Dedicated Supabase project and PostgreSQL schema
- [x] Row-level security and least-privilege merchant permissions
- [x] Server-side sandbox verification Edge Function
- [x] Frontend API helpers for persistent requests and verification
- [x] Public interactive sandbox demo (no signup required)
- [x] Merchant registration/sign-in UI and session handling
- [x] Persistent dashboard request loading and creation
- [x] Sandbox verification wired to the deployed Edge Function
- [ ] Production-grade session architecture and security review
- [ ] Deployment and recorded demo

## Track

Fintech and Payments — proposed Zura Hack Beta Edition submission track.
