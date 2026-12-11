do $$
begin
  if to_regclass('public.payment_requests') is not null then
    update public.payment_requests
    set status = 'review',
        metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
          'legacy_paid_reclassified', true,
          'reclassified_at', now(),
          'reclassification_reason', 'legacy_sandbox_payload_was_not_independently_verified'
        ),
        updated_at = now()
    where status = 'paid';
  end if;
end
$$;
