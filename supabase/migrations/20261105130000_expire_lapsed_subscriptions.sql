-- When a paid plan runs out and is not renewed:
--   * the paid plan is marked "expired" (it stays on record and keeps any unused AI credits),
--   * the client is moved onto the Free plan so paid features stop working,
--   * paying again brings back the SAME plan record, so unused credits come back with it.
-- Nothing here deletes anything.

begin;

-- 1. Mark lapsed paid plans as expired and make sure the client has a Free plan row.
create or replace function public.expire_lapsed_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_free_plan_id uuid;
  v_count integer := 0;
  r record;
begin
  select id into v_free_plan_id
  from public.subscription_plans
  where tier = 'free'
  order by created_at asc
  limit 1;

  for r in
    update public.user_subscriptions us
       set status = 'expired',
           updated_at = now()
      from public.subscription_plans sp
     where sp.id = us.plan_id
       and sp.tier <> 'free'
       and us.status = 'active'
       and us.expires_at is not null
       and us.expires_at <= now()
    returning us.user_id
  loop
    v_count := v_count + 1;
    if v_free_plan_id is not null
       and not exists (
         select 1 from public.user_subscriptions x
         where x.user_id = r.user_id and x.status = 'active'
       ) then
      insert into public.user_subscriptions (user_id, plan_id, status, started_at, expires_at)
      values (r.user_id, v_free_plan_id, 'active', now(), null);
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_lapsed_subscriptions() from public;
grant execute on function public.expire_lapsed_subscriptions() to service_role;

-- 2. One safe way to start or renew a paid plan.
--    Brings back a lapsed paid plan (with its unused credits) instead of starting a blank one.
create or replace function public.activate_subscription(
  p_user_id uuid,
  p_plan_id uuid,
  p_billing_interval text,
  p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row_id uuid;
  v_tier text;
begin
  select tier into v_tier from public.subscription_plans where id = p_plan_id;
  if v_tier is null then
    raise exception 'PLAN_NOT_FOUND';
  end if;

  -- Serialise changes for one client.
  perform pg_advisory_xact_lock(hashtext('activate_subscription:' || p_user_id::text));

  if v_tier <> 'free' then
    -- A lapsed paid plan comes back first, so unused credits return with it.
    select us.id into v_row_id
    from public.user_subscriptions us
    join public.subscription_plans sp on sp.id = us.plan_id
    where us.user_id = p_user_id
      and us.status = 'expired'
      and sp.tier <> 'free'
    order by us.started_at desc
    limit 1;

    if v_row_id is not null then
      -- Retire the temporary Free row so only one plan is active.
      update public.user_subscriptions us
         set status = 'expired', updated_at = now()
        from public.subscription_plans sp
       where sp.id = us.plan_id and sp.tier = 'free'
         and us.user_id = p_user_id and us.status = 'active';

      update public.user_subscriptions
         set plan_id = p_plan_id,
             status = 'active',
             started_at = now(),
             expires_at = p_expires_at,
             billing_interval = coalesce(p_billing_interval, billing_interval),
             updated_at = now()
       where id = v_row_id;
      return v_row_id;
    end if;
  end if;

  -- Otherwise change the current active row in place (for example Free to paid, or an upgrade).
  select id into v_row_id
  from public.user_subscriptions
  where user_id = p_user_id and status = 'active'
  order by started_at desc
  limit 1;

  if v_row_id is not null then
    update public.user_subscriptions
       set plan_id = p_plan_id,
           started_at = now(),
           expires_at = p_expires_at,
           billing_interval = coalesce(p_billing_interval, billing_interval),
           updated_at = now()
     where id = v_row_id;
    return v_row_id;
  end if;

  insert into public.user_subscriptions (user_id, plan_id, status, started_at, expires_at, billing_interval)
  values (p_user_id, p_plan_id, 'active', now(), p_expires_at, coalesce(p_billing_interval, 'monthly'))
  returning id into v_row_id;
  return v_row_id;
end;
$$;

revoke all on function public.activate_subscription(uuid, uuid, text, timestamptz) from public;
grant execute on function public.activate_subscription(uuid, uuid, text, timestamptz) to service_role;

-- 3. AI credits can never be spent on a plan whose end date has passed,
--    even in the short gap before the hourly check marks it expired.
create or replace function public.spend_ai_credit(
  p_user_id uuid,
  p_credit_type text,
  p_amount numeric,
  p_description text default null
) returns table (remaining numeric, subscription_id uuid)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_subscription_id uuid;
  v_total_limit numeric := 0;
  v_used numeric := 0;
begin
  if p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select us.id,
         coalesce(sp.ai_generation_credits, 0)
    into v_subscription_id, v_total_limit
  from public.user_subscriptions us
    join public.subscription_plans sp on sp.id = us.plan_id
  where us.user_id = p_user_id
    and us.status = 'active'
    and (us.expires_at is null or us.expires_at > now())
  order by us.started_at desc
  limit 1;

  if v_subscription_id is null then
    raise exception 'NO_ACTIVE_SUBSCRIPTION';
  end if;

  if p_credit_type not in ('text', 'image', 'video') then
    raise exception 'INVALID_CREDIT_TYPE';
  end if;

  if v_total_limit <= 0 then
    raise exception 'NO_CREDITS_AVAILABLE';
  end if;

  select coalesce(sum(l.amount), 0)
    into v_used
    from public.ai_credit_ledger l
   where l.user_id = p_user_id
     and (
       l.subscription_id = v_subscription_id
       or (l.subscription_id is null and v_subscription_id is null)
     );

  if v_used + p_amount > v_total_limit then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  insert into public.ai_credit_ledger (user_id, subscription_id, credit_type, amount, description)
  values (p_user_id, v_subscription_id, p_credit_type, p_amount, coalesce(p_description, 'AI generation spend'));

  remaining := greatest(v_total_limit - (v_used + p_amount), 0);
  subscription_id := v_subscription_id;
  return next;
end;
$$;

grant execute on function public.spend_ai_credit(uuid, text, numeric, text) to service_role;

-- 4. Run the expiry check every hour (only if the scheduler extension is switched on).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('expire-lapsed-subscriptions')
    where exists (select 1 from cron.job where jobname = 'expire-lapsed-subscriptions');
    perform cron.schedule('expire-lapsed-subscriptions', '5 * * * *', 'select public.expire_lapsed_subscriptions();');
  else
    raise notice 'pg_cron is not enabled: schedule expire_lapsed_subscriptions() hourly another way.';
  end if;
end;
$$;

commit;
