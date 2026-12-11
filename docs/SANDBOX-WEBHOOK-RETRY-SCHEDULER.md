# Sandbox webhook retry scheduler

## Purpose
The Paystack webhook receiver persists signed events to `pb_provider_webhook_inbox`. The processor records bounded exponential backoff in `available_at` when a retryable failure occurs. A separate scheduled caller is required to revisit rows whose retry time has arrived.

This isolated Cloudflare Worker calls only:

`POST /functions/v1/process-paystack-webhook`

with `{"batch":true}` every five minutes. The existing processor selects only Paystack rows in the `sandbox` environment and only claims `received` or `failed` rows whose `available_at` is due. It does not call the Paystack API directly; the existing processor performs sandbox-only verification and ledger handling.

## Deployment boundary

- Worker name: `paybridge-sandbox-retry`
- Configuration: `wrangler.retry.toml`
- Cron: every five minutes
- Deployment workflow: manually dispatched `Deploy PAYBRIDGE sandbox retry scheduler`
- Deployment branch: `paybridge-command-centre` only
- This worker is separate from the customer-facing `paybridge` Worker.
- The production deployment workflow and production branch are unchanged.
- No live Paystack credentials or live payment route are supported by this scheduler.

## Setup

1. If the Worker does not exist yet, run the manual GitHub Actions workflow from branch `paybridge-command-centre` once to create it. The Cron Trigger is created with the Worker; until the secret is added, scheduled invocations will fail closed with a missing-secret error and will not call Supabase.
2. In Cloudflare Dashboard → Workers & Pages → `paybridge-sandbox-retry` → Settings → Variables and Secrets, add `SUPABASE_SECRET_KEY` as a **Secret**, not a plaintext variable. Use the project's Supabase secret API key accepted by the existing `withSupabase({ auth: "secret" })` processor.
3. Do not paste the key into GitHub, source files, chat, or `wrangler.retry.toml`.
4. If the Worker already existed before the secret was added, no redeployment is required for the binding to become available. The next scheduled invocation should pick it up.
5. Confirm the Cron Trigger appears on the Worker and inspect invocation logs for `sandbox_webhook_retry_sweep_complete`.

The repository's existing GitHub Actions Cloudflare API token is required for the manual deployment workflow.

## Safety and operational notes

- The Worker has no public processing endpoint; its fetch handler returns 404.
- It validates the exact configured Supabase project hostname and HTTPS origin before making a request.
- The Supabase secret API key is sent only in the `apikey` header. It is not a JWT and must not be sent as a bearer token.
- The processor response body is not logged; only the processed count or a sanitized error is logged.
- The batch processor is limited to 25 events per invocation. Remaining due events are picked up on later runs.
- This does not configure automatic reconciliation. Reconciliation remains a separately initiated sandbox operation pending its own operational review.
- Hosted sandbox end-to-end retry evidence is still required after setup. Passing unit tests does not prove a deployed Cron Trigger or a real sandbox webhook retry.
