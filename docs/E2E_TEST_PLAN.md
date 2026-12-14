# PAYBRIDGE — sandbox E2E and submission test plan

Last updated: 2026-12-14

This plan separates observed hosted evidence, code-path review, automated tests and owner-run checks. All payment testing is sandbox-only. Never send real funds, use live provider credentials, or paste secrets into chat, logs or source control.

## Verified hosted evidence

| Area | Status | Evidence and limits |
|---|---|---|
| Invalid webhook signature | Passed (owner-run) | Hosted webhook returned HTTP 401 with `invalid_webhook_signature` for an invalid signature. |
| Webhook event deduplication | Database constraint verified; signed HTTP replay pending | Unique key covers `provider_code`, `environment` and `provider_event_id`. The endpoint returns `{ received: true, duplicate: true }` for a duplicate insert. A valid signed replay against the hosted endpoint has not yet been observed. |
| Provider amount/currency checks | Code path verified; hosted mismatch scenario pending | `evaluatePaystackVerification` requires exact reference, currency and minor-unit amount equality. A rejected evaluation does not call the ledger-posting RPC; it records the verification result/status instead. A controlled hosted mismatch fixture is still required to prove this end-to-end. |
| Provider timeout/recovery | Code path verified; hosted timeout/recovery scenario pending | A network timeout changes a pending/processing intent to `unknown` and returns HTTP 202 with a retry-same-intent message. Retrying verification uses the same intent/reference. No ledger posting occurs unless provider verification later returns an exact accepted match. A hosted fault-injection/recovery run remains outstanding. |
| Hosted reconciliation | Passed | Latest Paystack sandbox run `e784e623-45ce-4afb-807d-3088cab49d4b` completed on 2026-12-14 10:35:13 UTC: 4 items, 4 matched, 0 exceptions. All 4 currently paid intents were covered by that same run. |
| Ledger integrity | Passed in read-only audit | 11 posted transactions and 22 entries; all 11 posted transactions have equal debit and credit totals. |
| Processed signed webhook evidence | Passed in read-only audit | 3 processed `charge.success` events were recorded with `signature_verified = true`. |
| Retry scheduler | Invocation evidence verified in prior audit | Supabase logs showed repeated POST calls to `process-paystack-webhook` at five-minute intervals with HTTP 200. This proves processor invocation, not every failure/recovery branch. |
| Business journey UI | Owner-reported pass | Owner confirms sandbox checkout, payment verification, ledger balance update and persistence after refresh. Independent visual review remains outstanding. |
| Mobile layout | Owner-reported pass | Owner reports Personal and Business screens work on mobile. Independent visual review remains outstanding. |

## Negative-case test matrix

Run these only in an isolated Paystack sandbox test account and a non-production/staging deployment with test-only credentials and disposable test records. Do not create malformed or replayed events against the public demo's production database. Do not disable signature verification, change production records, or share signing secrets.

| Case | Safe setup | Expected result | Evidence to capture |
|---|---|---|---|
| Duplicate signed webhook | Deliver the exact same valid sandbox event twice through the approved provider replay mechanism | First delivery is accepted; second is acknowledged as duplicate. The inbox has one event identity, processing is not repeated, and the intent has at most one ledger transaction. | Both HTTP status/body responses; inbox row count for the event identity; intent ledger link; ledger transaction count before/after. |
| Amount mismatch | Use a disposable sandbox intent and a provider-side sandbox transaction whose amount differs from the intent; never edit a real payment record to manufacture the mismatch | Verification returns `accepted: false` with `amount_mismatch`; no ledger-posting RPC is invoked and no ledger transaction is created for that intent. | HTTP response, intent status/verification metadata, and ledger count before/after. |
| Currency mismatch | Use a disposable sandbox intent/provider fixture with a different supported currency | Verification returns `accepted: false` with `currency_mismatch`; no ledger transaction is created. | HTTP response, intent metadata/status, and ledger count before/after. |
| Provider timeout then recovery | In staging, inject a network timeout for the provider verification request, then restore the sandbox provider connection and retry the same intent | First attempt returns HTTP 202 and status `unknown`; retry obtains provider data; only a fully matching successful response may post one ledger transaction. | First and second responses, intent status transition, provider reference, and exactly-one ledger transaction after recovery. |
| Invalid signature control | Send a deliberately invalid signature with a harmless synthetic payload to the isolated staging webhook | HTTP 401; no inbox event and no ledger mutation. | HTTP response and before/after inbox/ledger counts. |

### Required safeguards and pass criteria

- Use a separate staging deployment/database and Paystack `sk_test_` credentials only.
- Generate disposable sandbox intents for mismatch and timeout cases. Never alter the amount or currency of an existing paid intent.
- Record baseline counts for the test intent's inbox events and ledger transactions before each scenario.
- Never call internal service-role functions directly from a public client. Exercise the same authenticated/public entry point used by the application.
- A duplicate is not a pass merely because it returns HTTP 200: prove one event identity and no second ledger posting.
- A timeout is not a pass merely because the request returns 202: prove the same intent can recover and only one balanced ledger transaction is posted.
- If staging isolation or a provider-supported replay/fault-injection mechanism is unavailable, mark the scenario blocked/unverified rather than simulating success in production.
- Redact customer email, authorization headers, API keys, webhook signatures and other secrets from captured evidence.

## Remaining checks before submission

- [ ] Complete the signed duplicate webhook replay in isolated staging and verify no second ledger posting.
- [ ] Complete amount- and currency-mismatch hosted tests in isolated staging.
- [ ] Complete provider-timeout/recovery fault-injection test in isolated staging.
- [ ] Review current Personal and Business mobile screenshots for layout, hierarchy, overflow and visible placeholder controls; owner-run functional checks are not a substitute for independent visual QA.
- [ ] Confirm the latest GitHub Build check and Cloudflare deployment workflow runs complete successfully for the final application commit. The legacy Vercel status context may remain failed and is not the selected deployment target; report it separately rather than claiming every status context is green.
- [ ] Rehearse the 90-second demo and ensure each screen and claim matches the deployed sandbox.
- [ ] Keep the product boundary explicit: Personal money movement is simulated; Paystack checkout is sandbox-only; no live payouts, settlement, FX, custody or blockchain-verified crypto payments are available.

## 90-second demo sequence

1. Open the Business sign-in and dashboard.
2. Create a small sandbox payment request and show its unique reference.
3. Complete the hosted Paystack test checkout.
4. Return to PAYBRIDGE and show provider verification.
5. Open Reconciliation and show the latest batch: 4 matched, 0 exceptions.
6. Open Ledger and show the posted journal with equal debit and credit totals.
7. Briefly show the Personal preview and clearly identify its balance and money-movement actions as simulations.
8. Close by stating that PAYBRIDGE is a sandbox prototype, not a live financial service.

## Evidence language

Use “verified” only for checks with observed endpoint, database, log or CI evidence. Distinguish code-path review from hosted execution and attribute owner-run UI checks to the project owner. Do not claim the hosted negative-case scenarios are complete until the isolated staging runs and database checks have actually passed.

## Independent audit refresh — 2026-12-14

Current read-only hosted database totals:
- 4 paid sandbox intents; all 4 have ledger links.
- 3 processed `charge.success` webhook events with `signature_verified = true`.
- 11 posted ledger transactions and 22 entries; all 11 posted transactions balance.
- Latest reconciliation run `e784e623-45ce-4afb-807d-3088cab49d4b`: completed, 4 items, 4 matched, 0 exceptions; all 4 currently paid intents are covered in this run.

Latest main commit `dfd6427ddea54d34e18d6b4cde40a3940a979d71` passed Build check #646 and Deploy run #46. The deployment log confirms `GITHUB_SHA` was embedded in `dist/build-info.json`, `/build-info.json` was uploaded, and Cloudflare version `2ea7e462-0750-4a4a-a5b7-6eb65d98b595` was deployed; the Cloudflare deployment API reported it at 100% traffic. A later Wrangler upload created version #87 (`b6c80083-cfad-49b7-9c57-530f2f7a869a`) at 100% traffic, but its metadata does not include a source commit. The public build-info endpoint was inaccessible to this verification environment, so exact source parity for version #87 remains unconfirmed.

## Implementation review notes

The deployed webhook handler verifies the raw-body signature before persistence, derives a provider event identity, and treats a unique-constraint conflict as a duplicate acknowledgement. The checkout verification handler requires exact reference, currency and amount matches before invoking the ledger-posting RPC. On a provider network timeout it marks a pending/processing intent `unknown` and permits retrying the same intent. These are code-path observations; they do not replace the isolated hosted negative-case tests above.
