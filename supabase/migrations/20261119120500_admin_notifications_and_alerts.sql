-- Alerts, in plain words:
--   * admin_notifications: the admin "bell" list. Created only if it does not exist.
--   * send_scheduled_alerts(): run once a day. It adds an in-app message for:
--       - a client whose AI credits are running low (20% or less left);
--       - a client whose plan ends within 7 days, or has just ended;
--       - a client whose connected ad account has an error, was revoked, or whose
--         access has expired;
--       - a client whose approved ad ends within 3 days;
--       - the admin team when a platform's own access is about to expire / has
--         expired, its last connection test failed, or the exchange rate is stale.
--   Each alert is sent once (no daily repeats). Nothing is deleted.

begin;

create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  "timestamp" timestamptz not null default now(),
  read boolean not null default false,
  type text not null,
  title text not null,
  message text not null,
  priority text not null default 'medium',
  metadata jsonb
);

alter table public.admin_notifications enable row level security;

drop policy if exists "Admins read admin notifications" on public.admin_notifications;
create policy "Admins read admin notifications"
  on public.admin_notifications for select to authenticated
  using (public.user_is_admin());

drop policy if exists "Admins update admin notifications" on public.admin_notifications;
create policy "Admins update admin notifications"
  on public.admin_notifications for update to authenticated
  using (public.user_is_admin()) with check (public.user_is_admin());

drop policy if exists "Admins add admin notifications" on public.admin_notifications;
create policy "Admins add admin notifications"
  on public.admin_notifications for insert to authenticated
  with check (public.user_is_admin());

create index if not exists admin_notifications_key_idx
  on public.admin_notifications ((metadata ->> 'key'));

create or replace function public.send_scheduled_alerts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
  v_n integer;
begin
  -- 1. AI credits running low (once per credit period).
  with usage as (
    select us.user_id, us.id as sub_id,
           coalesce(us.ai_credit_period_start, us.started_at) as period_start,
           case
             when us.billing_interval = 'yearly' or sp.ai_credit_cycle = 'yearly'
               then coalesce(sp.ai_generation_credits_yearly, sp.ai_generation_credits, 0)
             else coalesce(sp.ai_generation_credits, 0)
           end as total
      from public.user_subscriptions us
      join public.subscription_plans sp on sp.id = us.plan_id
     where us.status = 'active'
       and (us.expires_at is null or us.expires_at > now())
  ), calc as (
    select u.*, u.total - coalesce((
             select sum(l.amount) from public.ai_credit_ledger l
              where l.subscription_id = u.sub_id and l.created_at >= u.period_start), 0) as remaining
      from usage u where u.total > 0
  ), ins as (
    insert into public.notifications (user_id, type, title, content, metadata)
    select c.user_id, 'ai_credits_low', 'AI credits running low',
           'You have ' || trim(to_char(greatest(c.remaining, 0), 'FM999990.##')) ||
           ' AI credits left in this billing period. They reset when your plan renews.',
           jsonb_build_object('key', 'credits:' || c.sub_id || ':' || c.period_start::date)
      from calc c
     where c.remaining <= c.total * 0.2
       and not exists (
         select 1 from public.notifications n
          where n.user_id = c.user_id and n.type = 'ai_credits_low'
            and n.metadata ->> 'key' = 'credits:' || c.sub_id || ':' || c.period_start::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  -- 2. Plan ending within 7 days.
  with ins as (
    insert into public.notifications (user_id, type, title, content, metadata)
    select us.user_id, 'subscription_expiring', 'Your plan is about to end',
           'Your ' || sp.name || ' plan ends on ' || to_char(us.expires_at, 'DD Mon YYYY') ||
           '. Renew to keep your paid features.',
           jsonb_build_object('key', 'expiring:' || us.id || ':' || us.expires_at::date)
      from public.user_subscriptions us
      join public.subscription_plans sp on sp.id = us.plan_id
     where us.status = 'active' and sp.tier::text <> 'free'
       and us.expires_at > now() and us.expires_at <= now() + interval '7 days'
       and not exists (
         select 1 from public.notifications n
          where n.user_id = us.user_id and n.type = 'subscription_expiring'
            and n.metadata ->> 'key' = 'expiring:' || us.id || ':' || us.expires_at::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  -- 3. Plan has just ended (moved to Free).
  with ins as (
    insert into public.notifications (user_id, type, title, content, metadata)
    select us.user_id, 'subscription_expired', 'Your plan has ended',
           'Your ' || sp.name || ' plan has ended and your account is on the Free plan. Renew any time to switch your paid features back on.',
           jsonb_build_object('key', 'expired:' || us.id || ':' || us.expires_at::date)
      from public.user_subscriptions us
      join public.subscription_plans sp on sp.id = us.plan_id
     where us.status = 'expired' and sp.tier::text <> 'free'
       and us.expires_at is not null and us.expires_at > now() - interval '14 days'
       and not exists (
         select 1 from public.notifications n
          where n.user_id = us.user_id and n.type = 'subscription_expired'
            and n.metadata ->> 'key' = 'expired:' || us.id || ':' || us.expires_at::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  -- 4. A client's connected ad account has a problem.
  if to_regclass('public.user_platform_connections') is not null then
    with ins as (
      insert into public.notifications (user_id, type, title, content, metadata)
      select c.user_id, 'platform_disconnected', 'An ad account needs reconnecting',
             'Your ' || replace(c.platform::text, '_', ' ') ||
             ' connection needs attention (' ||
             case when c.status in ('error', 'revoked') then c.status else 'access expired' end ||
             '). Please reconnect it in your settings so publishing keeps working.',
             jsonb_build_object('key', 'conn:' || c.id || ':' || c.status || ':' || c.updated_at::date)
        from public.user_platform_connections c
       where (c.status in ('error', 'revoked')
              or (c.status = 'connected' and c.token_expires_at is not null and c.token_expires_at < now()))
         and not exists (
           select 1 from public.notifications n
            where n.user_id = c.user_id and n.type = 'platform_disconnected'
              and n.metadata ->> 'key' = 'conn:' || c.id || ':' || c.status || ':' || c.updated_at::date)
      returning 1
    ) select count(*) into v_n from ins;
    v_total := v_total + v_n;
  end if;

  -- 4b. A client's ad is about to expire (within 3 days). Once per ad and end date.
  with ins as (
    insert into public.notifications (user_id, type, title, content, metadata)
    select a.user_id, 'ads_expiring', 'One of your ads is about to expire',
           'Your ad "' || left(coalesce(a.title, 'Untitled'), 80) || '" ends on ' ||
           to_char(a.expires_at, 'DD Mon YYYY') || '. Renew or create a new ad to keep it running.',
           jsonb_build_object('key', 'adexp:' || a.id || ':' || a.expires_at::date)
      from public.ads a
     where a.status = 'approved'
       and coalesce(a.admin_override_expiry, false) = false
       and a.expires_at is not null
       and a.expires_at > now() and a.expires_at <= now() + interval '3 days'
       and not exists (
         select 1 from public.notifications n
          where n.user_id = a.user_id and n.type = 'ads_expiring'
            and n.metadata ->> 'key' = 'adexp:' || a.id || ':' || a.expires_at::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  -- 5. Adverteese's own platform access (admin team).
  with ins as (
    insert into public.admin_notifications (type, title, message, priority, metadata)
    select 'platform_token', initcap(replace(pc.platform, '_', ' ')) || ' access needs refreshing',
           case when pc.token_expires_at < now()
                then 'The saved access for this platform expired on ' || to_char(pc.token_expires_at, 'DD Mon YYYY') || '.'
                else 'The saved access for this platform expires on ' || to_char(pc.token_expires_at, 'DD Mon YYYY') || '.' end,
           case when pc.token_expires_at < now() then 'high' else 'medium' end,
           jsonb_build_object('key', 'token:' || pc.platform || ':' || pc.token_expires_at::date)
      from public.platform_configurations pc
     where pc.enabled and pc.token_expires_at is not null
       and pc.token_expires_at <= now() + interval '7 days'
       and not exists (
         select 1 from public.admin_notifications a
          where a.metadata ->> 'key' = 'token:' || pc.platform || ':' || pc.token_expires_at::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  with ins as (
    insert into public.admin_notifications (type, title, message, priority, metadata)
    select 'platform_test_failed', initcap(replace(pc.platform, '_', ' ')) || ' connection test failed',
           'The last connection test failed on ' || to_char(pc.last_test_at, 'DD Mon YYYY') || '. Open Platform settings to reconnect.',
           'high',
           jsonb_build_object('key', 'test:' || pc.platform || ':' || pc.last_test_at::date)
      from public.platform_configurations pc
     where pc.enabled and pc.test_status = 'failed' and pc.last_test_at is not null
       and not exists (
         select 1 from public.admin_notifications a
          where a.metadata ->> 'key' = 'test:' || pc.platform || ':' || pc.last_test_at::date)
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  -- 6. The exchange rate has gone stale (dollar prices stop updating after 14 days).
  --    Once per week.
  with ins as (
    insert into public.admin_notifications (type, title, message, priority, metadata)
    select 'exchange_rate_stale', 'Exchange rate is out of date',
           'The saved USD to GBP rate was last updated on ' || to_char(r.updated_at, 'DD Mon YYYY') ||
           '. Dollar prices will not follow pound prices until it is refreshed. Check the update-currency-rates schedule.',
           'high',
           jsonb_build_object('key', 'fx:' || to_char(now(), 'IYYY-IW'))
      from (select max(updated_at) as updated_at from public.currency_rates
             where upper(from_currency) = 'USD' and upper(to_currency) = 'GBP') r
     where (r.updated_at is null or r.updated_at < now() - interval '14 days')
       and not exists (
         select 1 from public.admin_notifications a
          where a.metadata ->> 'key' = 'fx:' || to_char(now(), 'IYYY-IW'))
    returning 1
  ) select count(*) into v_n from ins;
  v_total := v_total + v_n;

  return v_total;
end;
$$;

revoke all on function public.send_scheduled_alerts() from public;
grant execute on function public.send_scheduled_alerts() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('send-scheduled-alerts')
    where exists (select 1 from cron.job where jobname = 'send-scheduled-alerts');
    perform cron.schedule('send-scheduled-alerts', '30 8 * * *', 'select public.send_scheduled_alerts();');
  else
    raise notice 'pg_cron is not enabled: run send_scheduled_alerts() daily another way.';
  end if;
end;
$$;

commit;
