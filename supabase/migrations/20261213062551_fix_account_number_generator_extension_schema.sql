-- Correct the pgcrypto schema qualification on hosted Supabase projects.
-- The original migration is already applied; this forward migration replaces only
-- the generator function and leaves all existing account identifiers unchanged.
create or replace function public.pb_generate_account_number(p_account_type text)
returns text
language plpgsql
security definer
set search_path = ''
as $pb$
declare
  v_prefix text;
  v_number text;
  v_bytes bytea;
  v_value numeric;
  i integer;
begin
  if p_account_type not in ('personal', 'business') then
    raise exception 'invalid_account_type';
  end if;

  v_prefix := case when p_account_type = 'personal' then 'PB-PER-' else 'PB-BIZ-' end;
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_value := 0;
    for i in 0..7 loop
      v_value := v_value * 256 + get_byte(v_bytes, i);
    end loop;
    v_number := v_prefix || lpad(mod(v_value, 10000000000)::bigint::text, 10, '0');
    exit when not exists (
      select 1 from public.merchant_profiles where account_number = v_number
    );
  end loop;
  return v_number;
end;
$pb$;

revoke all on function public.pb_generate_account_number(text) from public, anon, authenticated;
