# Hosted sandbox evidence, 2026-12-13

Source key: **DB** = read-only query of the hosted Supabase project; **Logs** = Supabase function logs; **Owner** = reported by the project owner and not independently reproduced; **Code** = read from the repository.

| Check | Result | Source |
| --- | --- | --- |
| Repository `main` | `8f55f8b` (config.toml only since `bac1b89`) | Code |
| Paid intents / cancelled intents | 2 / 10 | DB |
| Ledger transactions / entries | 2 / 4, none unbalanced | DB |
| Paid intents without a ledger link | 0 | DB |
| Reconciliation runs | 2 completed, each 2 matched, 0 exceptions (4 matched items) | DB |
| Webhook inbox | 1 row, `charge.success`, signature verified, processed | DB |
| Inbox uniqueness | Unique index on provider code, environment, provider event id | DB |
| Temporary duplicate test row | Removed; inbox still holds only the original row | Owner, DB |
| Invalid webhook signature | HTTP 401 `invalid_webhook_signature` | Owner |
| Retry scheduler | 55 POST calls to `process-paystack-webhook`, all HTTP 200, one every five minutes, 09:00-13:30 UTC | Logs |
| Retry Worker | Deployed; cron `*/5 * * * *`; secret binding present; code validates project host | Owner, Code |
| Execute rights on `pb_post_verified_payment` | service role only | DB |
| Account types / duplicate account numbers | business 2, personal 4 / none | DB |
| Profile edit rights | users may update only `business_name` and `contact_email`; identity guard trigger present | DB |
| Automated tests | 75 checks passed in Codespaces | Owner |
| Mobile review, Personal and Business | navigation and dashboards work | Owner |

## Not yet verified
- A **valid signed** webhook replay at the endpoint (database dedupe is verified; endpoint behaviour is not).
- Hosted amount-mismatch, currency-mismatch and provider-timeout cases.
- A live attempt to mutate a posted ledger row (protections exist; a live rejection test is not recorded).
- GitHub Actions status on the current `main` commit.
- A byte-for-byte match between deployed Edge Functions and the repository.

## Scope reminder
Sandbox prototype only. Personal transfers, wallet balance, gift cards and the demo PIN are simulations. Crypto payloads are review-only. No live payments, payouts, settlement, FX, custody or KYC/KYB exist.
