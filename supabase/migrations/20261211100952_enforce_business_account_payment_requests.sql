do $$
begin
  if to_regclass('public.payment_requests') is not null then
    drop policy if exists "Merchants can create own payment requests" on public.payment_requests;
    drop policy if exists "Merchants can read own payment requests" on public.payment_requests;
    drop policy if exists "Merchants can update own payment requests" on public.payment_requests;

    create policy "Business accounts can create own payment requests"
    on public.payment_requests for insert to authenticated
    with check (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    );

    create policy "Business accounts can read own payment requests"
    on public.payment_requests for select to authenticated
    using (
      (select auth.uid()) = merchant_id
      and exists (
        select 1 from public.merchant_profiles mp
        where mp.user_id = (select auth.uid())
          and mp.account_type = 'business'
      )
    );

    create policy "Business accounts can update own payment requests"
    on public.payment_requests for update to authenticated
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
