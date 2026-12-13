-- Preserve the two legacy sandbox observations, but remove their misleading
-- verified label because no independent blockchain verification occurred.
-- Some clean installs do not include the legacy public.payment_events table;
-- these historical rows are optional and must not block the migration chain.
do $migration$
begin
  if to_regclass('public.payment_events') is not null then
    update public.payment_events
    set verification_status = 'review',
        verification_reasons = array_append(
          coalesce(verification_reasons, array[]::text[]),
          'legacy_sandbox_payload_not_independently_verified'
        )
    where id in (
      'ba07dce7-59a8-41de-a6b4-1b7e7e974206',
      '3ba69ba1-e955-439c-909a-76559a445362'
    )
    and source = 'sandbox'
    and event_type = 'payment.observed'
    and verification_status = 'verified';
  end if;
end;
$migration$;
