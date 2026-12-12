begin;

select plan(2);

insert into public.pb_provider_webhook_inbox (
  provider_code,
  environment,
  provider_event_id,
  event_type,
  payload,
  signature_verified
) values (
  'paystack',
  'sandbox',
  'charge.success:paybridge-replay-fixture-001',
  'charge.success',
  '{"event":"charge.success","data":{"id":900001,"reference":"PB-REPLAY-FIXTURE-001","amount":12500,"currency":"NGN"}}'::jsonb,
  true
);

select is(
  (
    select count(*)::integer
    from public.pb_provider_webhook_inbox
    where provider_code = 'paystack'
      and environment = 'sandbox'
      and provider_event_id = 'charge.success:paybridge-replay-fixture-001'
  ),
  1,
  'first signed provider event is persisted once'
);

-- The receiver treats the unique-key conflict as a successful duplicate
-- acknowledgement. This models the database idempotency boundary without
-- invoking a live provider or mutating any hosted payment record.
insert into public.pb_provider_webhook_inbox (
  provider_code,
  environment,
  provider_event_id,
  event_type,
  payload,
  signature_verified
) values (
  'paystack',
  'sandbox',
  'charge.success:paybridge-replay-fixture-001',
  'charge.success',
  '{"event":"charge.success","data":{"id":900001,"reference":"PB-REPLAY-FIXTURE-001","amount":12500,"currency":"NGN"}}'::jsonb,
  true
)
on conflict (provider_code, environment, provider_event_id) do nothing;

select is(
  (
    select count(*)::integer
    from public.pb_provider_webhook_inbox
    where provider_code = 'paystack'
      and environment = 'sandbox'
      and provider_event_id = 'charge.success:paybridge-replay-fixture-001'
  ),
  1,
  're-delivering the same provider event does not create a second inbox row'
);

select * from finish();

rollback;
