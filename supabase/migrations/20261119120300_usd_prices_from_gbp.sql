-- Pound prices are the anchor. The dollar price of Basic and Premium is worked
-- out from the pound price using the exchange rate saved in the currency_rates
-- table, rounded to the nearest whole dollar. Safe rules:
--   * only plans that have a pound price, and are not Free or Enterprise;
--   * if the rate is missing, looks wrong, or is older than 14 days, nothing
--     changes (the last dollar prices stay in place);
--   * the yearly dollar price follows the yearly pound price.
-- Nothing is deleted. Safe to run again.

begin;

create or replace function public.refresh_plan_usd_prices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gbp_per_usd numeric;
  v_updated timestamptz;
  v_usd_per_gbp numeric;
  v_count integer := 0;
begin
  select rate, updated_at
    into v_gbp_per_usd, v_updated
  from public.currency_rates
  where upper(from_currency) = 'USD' and upper(to_currency) = 'GBP'
  order by updated_at desc
  limit 1;

  if v_gbp_per_usd is null
     or v_gbp_per_usd not between 0.4 and 1.5
     or v_updated is null
     or v_updated < now() - interval '14 days' then
    return 0;
  end if;

  v_usd_per_gbp := 1 / v_gbp_per_usd;

  with changed as (
    update public.subscription_plans sp
       set price = round(sp.price_gbp * v_usd_per_gbp),
           price_yearly = case
             when sp.price_yearly_gbp is not null and sp.price_yearly_gbp > 0
               then round(sp.price_yearly_gbp * v_usd_per_gbp)
             else sp.price_yearly
           end,
           updated_at = now()
     where sp.tier::text in ('basic', 'premium')
       and sp.price_gbp is not null and sp.price_gbp > 0
       and (
         sp.price is distinct from round(sp.price_gbp * v_usd_per_gbp)
         or (sp.price_yearly_gbp is not null and sp.price_yearly_gbp > 0
             and sp.price_yearly is distinct from round(sp.price_yearly_gbp * v_usd_per_gbp))
       )
    returning sp.id
  )
  select count(*) into v_count from changed;

  return v_count;
end;
$$;

revoke all on function public.refresh_plan_usd_prices() from public;
grant execute on function public.refresh_plan_usd_prices() to service_role;

-- Premium's pound price is 85 a month (850 a year). Only filled in where none is saved yet.
update public.subscription_plans
   set price_gbp = 85, price_yearly_gbp = coalesce(price_yearly_gbp, 850), updated_at = now()
 where tier::text = 'premium' and price_gbp is null;

-- Run once now, then every day at 03:15 (only if the scheduler extension is on).
select public.refresh_plan_usd_prices();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('refresh-plan-usd-prices')
    where exists (select 1 from cron.job where jobname = 'refresh-plan-usd-prices');
    perform cron.schedule('refresh-plan-usd-prices', '15 3 * * *', 'select public.refresh_plan_usd_prices();');
  else
    raise notice 'pg_cron is not enabled: run refresh_plan_usd_prices() daily another way.';
  end if;
end;
$$;

commit;
