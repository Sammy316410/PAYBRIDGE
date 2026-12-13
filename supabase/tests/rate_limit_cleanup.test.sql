begin;
select plan(2);

insert into private.public_payment_rate_limits
  (key_hash, window_started_at, request_count, expires_at)
values
  (repeat('e', 64), now() - interval '10 minutes', 1, now() - interval '5 minutes')
on conflict (key_hash) do update
  set window_started_at = excluded.window_started_at,
      request_count = excluded.request_count,
      expires_at = excluded.expires_at;

select is(
  private.prune_expired_public_payment_rate_limits(),
  1,
  'expired rate-limit buckets are removed by the cleanup function'
);
select is(
  (select count(*)::integer from private.public_payment_rate_limits where key_hash = repeat('e', 64)),
  0,
  'expired rate-limit bucket is no longer stored'
);

select * from finish();
rollback;
