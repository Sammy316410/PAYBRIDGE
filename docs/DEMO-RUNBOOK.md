# PAYBRIDGE — demo runbook

Sandbox only. Never use live credentials or real funds.

## Before recording
- Open the deployed PAYBRIDGE sandbox app and confirm the Business demo account can sign in.
- Prepare one completed sandbox payment request with a provider-verified result.
- Open the matching payment activity, Ledger and Reconciliation views in advance.
- Confirm the journal is balanced and the latest recorded reconciliation result is still accurate.
- Check the Personal preview on the recording phone; identify all wallet/transfer actions as simulations.
- Rehearse the screen flow once on the actual phone. Keep the recording to one continuous, legible walkthrough if possible.
- If any screen or network call behaves differently from the rehearsed result, skip that step and describe only what the evidence supports.

## One 90-second demo
1. **Problem (10s):** “A customer says they've paid and sends a screenshot. How does a business know?”
2. **Request (15s):** Show the Business dashboard and a prepared payment request with its unique reference.
3. **Provider verification (20s):** Show the completed Paystack sandbox payment and its provider-verified status. Explain that the backend checks reference, currency and exact amount before accepting it. Be clear that this does not verify ordinary transfers into a merchant's existing bank account.
4. **Ledger (15s):** Open the merchant ledger and show the posted journal with equal debit and credit totals.
5. **Reconciliation (10s):** Show the latest recorded reconciliation result.
6. **Scope (10s):** Briefly show Personal and clearly say its wallet, transfers and gift cards are simulations.
7. **Close (10s):** “PAYBRIDGE helps merchants verify the payment, then trace the record. This is a sandbox prototype, and our next step is validating the workflow with merchants.”

## Optional negative-case evidence
If already rehearsed on the device, show the previously observed unpaid sandbox checkout result: unsuccessful verification, dashboard still awaiting, and no new ledger entry. State that this confirms only that observed unpaid case; it does not prove every failure mode. This is optional and should not interrupt the main paid-payment story.

## Fallback
If the live checkout or network is unreliable, use the prepared completed sandbox request and show its provider verification, ledger and reconciliation evidence. A screen recording or screenshots may be used as backup, but do not edit or manufacture provider results.

## Do not claim
- Do not initiate real-money payments or use live credentials.
- Do not edit database rows or manufacture provider responses.
- Do not claim a valid signed endpoint replay, hosted amount/currency mismatch, timeout or full retry/recovery matrix has passed.
- Do not describe PAYBRIDGE as a production-ready or licensed payment gateway.
- Do not describe Personal wallet, transfer, gift-card or utility features as real money movement.
- Do not demo placeholder controls such as the notification bell.
