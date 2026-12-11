do $$
begin
  if to_regclass('public.webhook_endpoints') is not null then
    drop policy if exists "Merchants can read own webhook endpoints" on public.webhook_endpoints;
    drop policy if exists "Merchants can create own webhook endpoints" on public.webhook_endpoints;
    drop policy if exists "Merchants can update own webhook endpoints" on public.webhook_endpoints;

    create policy "Business accounts can read own webhook endpoints"
    on public.webhook_endpoints for select to authenticated
    using (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    );

    create policy "Business accounts can create own webhook endpoints"
    on public.webhook_endpoints for insert to authenticated
    with check (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    );

    create policy "Business accounts can update own webhook endpoints"
    on public.webhook_endpoints for update to authenticated
    using (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    )
    with check (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    );
  end if;
end
$$;
