-- Prevent refund-flagged intents from ever being automatically marked paid again.
-- Refunds remain manual-review only; this does not create an automatic ledger reversal.
create or replace function public.pb_prevent_refund_review_reposting()
returns trigger
language plpgsql
set search_path = ''
as $pb$
begin
  if coalesce(old.metadata, '{}'::jsonb) ? 'refundReview'
     and new.status in ('paid', 'reconciled') then
    raise exception 'refund_review_blocks_automatic_reposting';
  end if;
  return new;
end;
$pb$;

drop trigger if exists pb_refund_review_reposting_guard on public.pb_payment_intents;
create trigger pb_refund_review_reposting_guard
before update of status on public.pb_payment_intents
for each row execute function public.pb_prevent_refund_review_reposting();

revoke all on function public.pb_prevent_refund_review_reposting() from public, anon, authenticated;

-- TRUNCATE bypasses row-level immutability triggers; do not grant it to service_role.
revoke truncate on public.pb_ledger_transactions, public.pb_ledger_entries from service_role;
