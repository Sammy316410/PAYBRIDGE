# PAYBRIDGE demo runbook

Sandbox only. Never use live credentials or real funds.

## Before the demo
- Open the deployed app and confirm the Business demo account can sign in.
- Keep one already-paid sandbox request ready.
- Keep one unpaid sandbox request ready only if the negative-payment step has been rehearsed on the demo device.
- For the unpaid step, press **Verify provider payment**. The observed expected result is unsuccessful, dashboard remains awaiting, and no ledger entry is created. If the UI differs, skip this step and explain the evidence verbally.
- Open Ledger and Reconciliation in advance. Confirm balanced entries and the latest reconciliation result (2 matched, 0 exceptions).
- Check the Personal preview on the phone; identify all wallet/transfer actions as simulations.
- Have a screen recording or screenshots as a fallback if live network conditions are poor.

## 90-second demo
1. **Problem:** “A customer says they've paid and sends a screenshot. How does a business know?”
2. **Unpaid test:** show that an unpaid sandbox checkout is not marked paid. Do not claim this covers every failure mode.
3. **Paid test:** show an already-paid sandbox request confirmed by Paystack provider verification.
4. **Ledger:** show the posted journal and equal debit/credit totals.
5. **Reconciliation:** show the latest completed run with 2 matched items and 0 exceptions.
6. **Scope:** show Personal preview briefly and clearly say wallet balances, transfers and gift cards are simulations.
7. **Close:** “Don't trust the screenshot. Verify the payment.”

## Do not do
- Do not initiate real-money payments or use live credentials.
- Do not edit database rows or manufacture provider responses.
- Do not claim a valid signed endpoint replay, hosted amount/currency mismatch, or timeout test has passed.
- Do not describe PAYBRIDGE as a production-ready or licensed payment gateway.
- Do not demo placeholder controls such as the notification bell.
