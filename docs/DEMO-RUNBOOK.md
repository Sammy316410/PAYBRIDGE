# PAYBRIDGE demo runbook

Sandbox only. Never use live credentials or real funds.

## Before the demo (do this the day before and again an hour before)
- [ ] Open the live site and confirm `/build-info.json` shows the commit you expect.
- [ ] Sign in as the Business demo account on the demo device; keep one signed-in tab ready.
- [ ] Have one **unpaid** request ready (for the "fool it" moment) and one **already paid** request ready.
- [ ] **Rehearse the unpaid step:** press Verify provider payment on the unpaid request and read the on-screen message. It must clearly say the payment is not paid. If it does not, drop the "fool it" step.
- [ ] Open Ledger and Reconciliation once so they load fast.
- [ ] Run reconciliation once; confirm the result is matched with 0 exceptions.
- [ ] Open the Personal account on the phone and check the Home screen loads.
- [ ] Record a 60-second screen capture of the full flow as a fallback.
- [ ] Charge the phone; turn off notifications; close other tabs.

## During the demo
- Do not start a new Paystack payment on stage; checkout can be slow. Use the already-paid request.
- If a screen does not load, switch to the recording and keep talking.
- Say "sandbox" in the first ten seconds.
- Demonstrate three flows flawlessly rather than every feature.

## Do not do
- Do not edit database rows to make a demo look better.
- Do not click any control you have not rehearsed (for example the notification bell is a placeholder).
- Do not change deployment settings or secrets before the demo.

## After the demo
- Note any judge question you could not answer and add it to `docs/PITCH.md`.
