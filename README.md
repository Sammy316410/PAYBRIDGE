# PAYBRIDGE

**Payment requests and payment verification, made clear.**

PAYBRIDGE is a hackathon prototype for merchants who need a clear, auditable way to create digital-asset payment requests and reconcile incoming payments across supported networks.

## Current build status

The first milestone is an **interactive, sandbox-only dashboard** with sample payment requests, search and status filters, request creation, request details, and simulated verification scenarios. It uses local browser storage. It does not move money, connect wallets, custody assets, or verify real on-chain transactions.

## Product principles

- A payment is not marked paid just because a customer says they sent it.
- Every request has a unique reference and an explicit lifecycle.
- Amount, asset, network, destination and transaction reference must match before a payment can be considered verified.
- Duplicate, underpaid, overpaid, expired and failed cases must be visible.
- Never represent simulated activity as a real blockchain confirmation.

## MVP workflow

1. Merchant creates a payment request.
2. PAYBRIDGE generates a unique reference and checkout URL.
3. A sandbox payment event is submitted.
4. The verification engine checks the event against the request.
5. The dashboard records a clear result and audit trail.

## Development

Run `npm install`, then `npm run dev`.

## Milestones

- [x] Product scope and sandbox boundaries
- [x] Interactive React dashboard scaffold
- [x] Request creation, search, filters and details view
- [x] Sandbox verification scenario UI
- [ ] Independent verification engine and automated tests
- [ ] Server-side validation and persistent storage
- [ ] Deployment and recorded demo

## Track

Fintech and Payments — proposed Zura Hack Beta Edition submission track.
