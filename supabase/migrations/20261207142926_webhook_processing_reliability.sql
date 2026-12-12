-- PAYBRIDGE Phase 5: webhook processing retries and durable scheduling metadata.
alter table public.pb_provider_webhook_inbox
  add column if not exists last_attempt_at timestamptz,
  add column if not exists available_at timestamptz not null default now(),
  add column if not exists processing_started_at timestamptz;

create index if not exists pb_webhook_inbox_retry_idx
  on public.pb_provider_webhook_inbox (available_at, received_at)
  where status in ('received','failed');

comment on column public.pb_provider_webhook_inbox.available_at is
  'Earliest time this durable webhook event may be retried by the internal processor.';
comment on column public.pb_provider_webhook_inbox.processing_started_at is
  'Timestamp when a processor last claimed this event; stale claims can be recovered.';
