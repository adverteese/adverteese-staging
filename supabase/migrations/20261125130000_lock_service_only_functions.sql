-- Eight plan, wallet and scheduled-job functions are for the backend only.
-- Supabase also grants new functions straight to the anon and authenticated
-- roles, so "revoke from public" alone is not enough. Remove those grants
-- here; the backend key (service_role) and the database owner keep access.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'activate_subscription',
        'wallet_adjust_balance',
        'spend_ai_credit',
        'refresh_plan_usd_prices',
        'expire_lapsed_subscriptions',
        'send_scheduled_alerts',
        'update_currency_rates',
        'reactivate_extended_subscription'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
