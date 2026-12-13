-- Probabilistically prune expired rate-limit buckets without tying cleanup
-- to a single key's request count. This prevents idle keys from accumulating
-- forever while keeping cleanup off the normal request hot path.
create or replace function private.prune_expired_public_payment_rate_limits()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_deleted integer;
begin
  delete from private.public_payment_rate_limits
  where expires_at < clock_timestamp();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function private.prune_expired_public_payment_rate_limits()
  from public, anon, authenticated;
grant execute on function private.prune_expired_public_payment_rate_limits()
  to service_role;

create or replace function public.consume_public_payment_rate_limit(
  p_key_hash text,
  p_limit integer default 60,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_count integer;
begin
  if p_key_hash !~ '^[a-f0-9]{64}$'
     or p_limit < 1 or p_limit > 1000
     or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'invalid_rate_limit_parameters';
  end if;

  insert into private.public_payment_rate_limits as current_limit
    (key_hash, window_started_at, request_count, expires_at)
  values
    (p_key_hash, v_now, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (key_hash) do update
    set window_started_at = case
          when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then v_now else current_limit.window_started_at end,
        request_count = case
          when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then 1 else current_limit.request_count + 1 end,
        expires_at = case
          when current_limit.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then v_now + make_interval(secs => p_window_seconds)
          else current_limit.expires_at end
  returning request_count into v_count;

  -- One in every ~100 requests triggers global expiry cleanup.
  if random() < 0.01 then
    perform private.prune_expired_public_payment_rate_limits();
  end if;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.consume_public_payment_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_public_payment_rate_limit(text, integer, integer)
  to service_role;
