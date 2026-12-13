# PAYBRIDGE demo runbook

Sandbox only. Never use live credentials or real funds.

## Before the demo (do this the day before and again an hour before)
- [ ] Open the live site and confirm `/build-info.json` shows the commit you expect.
- [ ] Sign in as the Business demo account on the demo device; keep one signed-in tab ready.
- [ ] Have one **unpaid** request ready (for the "fool it" moment) and one **already paid** request ready.
- [ ] Preflight the unpaid request: confirm it is genuinely unpaid in the Paystack sandbox, then press **Verify provider payment** in PAYBRIDGE. Confirm PAYBRIDGE keeps it unpaid and displays a clear not-paid/pending result. Do not use a screenshot or browser redirect as evidence.
- [ ] If that check does not behave as expected, do not present the "fool it" moment as proven. Skip that interaction, state that the negative UI check is still under verification, and use the already-paid sandbox example only.
- [ ] Open Ledger and Reconciliation once so they load fast.
- [ ] Confirm reconciliation evidence: two completed runs, two matched items per run, zero exceptions.
- [ ] Open the Personal account on the phone and check the Home screen loads.
- [ ] Record a 60-second screen capture of the rehearsed flow as a fallback.
- [ ] Charge the phone; turn off notifications; close other tabs.

## During the demo
- Do not start a new Paystack payment on stage; checkout can be slow. Use the already-paid request.
- If a screen does not load, switch to the recording and keep talking.
- Say "sandbox" in the first ten seconds.
- Keep the unpaid request genuinely unpaid; do not edit database rows or manufacture a provider response.

## Do not do
- Do not edit database rows to make a demo look better.
- Do not click any control you have not rehearsed (for example the notification bell is a placeholder).
- Do not change deployment settings or secrets before the demo.
- Do not describe database-level duplicate protection as a completed valid signed endpoint replay test.

## After the demo
- Note any judge question you could not answer and add it to `docs/PITCH.md`.
