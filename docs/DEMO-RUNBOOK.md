# PAYBRIDGE — demo runbook

Sandbox only. Never use live credentials or real funds.

## Before recording
- Open the deployed PAYBRIDGE sandbox app and confirm the Business demo account can sign in.
- Prepare one completed sandbox payment request with a provider-verified result.
- Open the matching payment activity, Ledger and Reconciliation views in advance.
- Confirm the journal is balanced and the latest recorded reconciliation result is still accurate.
- Rehearse the screen flow once on the actual phone. Keep the recording to one continuous, legible walkthrough if possible.
- If any screen or network call behaves differently from the rehearsed result, skip that step and describe only what the evidence supports.

## One 90-second demo (Business screens only)
1. **Story (15s):** "When I buy from people, I watch how they check payment. I send money, show my screen, and they go hunting for an alert while I wait." This is your own observation. Do not call it merchant research.
2. **Request (15s):** On Payment links, create a link for the sale.
3. **Failure first (15s):** Before paying, tap **Verify with Paystack**. PAYBRIDGE says the payment is not confirmed: do not hand over the goods.
4. **Success (20s):** Pay with the Paystack test checkout, verify again, and show it marked verified.
5. **Record (15s):** In Operations, show the balanced ledger entry.
6. **Reconciliation (5s):** Run it and show the matched result.
7. **Close (5s):** "A screenshot is a claim. PAYBRIDGE checks it. This is a sandbox demo, and it does not yet check ordinary bank transfers."

Rehearse step 3 on the deployed app before relying on it.

## Extra example if asked
The signed-out demo shows a **simulated** amount mismatch marked "Needs review". Say it is sample data, not a provider result.

## Fallback
If the live checkout or network is unreliable, use the prepared completed sandbox request and show its provider verification, ledger and reconciliation evidence. A screen recording or screenshots may be used as backup, but do not edit or manufacture provider results.

## Do not claim
- Do not initiate real-money payments or use live credentials.
- Do not edit database rows or manufacture provider responses.
- Do not claim a valid signed endpoint replay, hosted amount/currency mismatch, timeout or full retry/recovery matrix has passed.
- Do not describe PAYBRIDGE as a production-ready or licensed payment gateway.
- Do not describe Personal wallet, transfer, gift-card or utility features as real money movement.
- Do not demo placeholder controls such as the notification bell.
