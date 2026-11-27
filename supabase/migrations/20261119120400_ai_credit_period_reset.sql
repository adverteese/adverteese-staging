-- AI credits reset on every paid renewal (they do not roll over).
-- Why not roll over: today the credit count is one running total for the whole
-- life of a plan row, with no monthly boundary, so a safe rollover with a
-- 6-month cut-off needs a new "credit batches" design. Resetting each period
-- is the safe choice and also fixes monthly clients never getting their
-- allowance back after using it.
--   * each plan row records when its current credit period began;
--   * credits used before that moment no longer count;
--   * a renewal or a fresh activation starts a new period.
-- Existing clients see no change until their next renewal. Safe to run again.

begin;

alter table public.user_subscriptions
  add column if not exists ai_credit_period_start timestamptz;

update public.user_subscriptions
   set ai_credit_period_start = started_at
 where ai_credit_period_start is null;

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
             ai_credit_period_start = now(),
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
           ai_credit_period_start = now(),
           expires_at = p_expires_at,
           billing_interval = coalesce(p_billing_interval, billing_interval),
           updated_at = now()
     where id = v_row_id;
    return v_row_id;
  end if;

  insert into public.user_subscriptions (user_id, plan_id, status, started_at, expires_at, billing_interval, ai_credit_period_start)
  values (p_user_id, p_plan_id, 'active', now(), p_expires_at, coalesce(p_billing_interval, 'monthly'), now())
  returning id into v_row_id;
  return v_row_id;
end;
$$;

revoke all on function public.activate_subscription(uuid, uuid, text, timestamptz) from public;
grant execute on function public.activate_subscription(uuid, uuid, text, timestamptz) to service_role;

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
  v_period_start timestamptz;
begin
  if p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  -- Same allowance the dashboard shows: the yearly allowance for yearly billing.
  select us.id,
         case
           when us.billing_interval = 'yearly' or sp.ai_credit_cycle = 'yearly'
             then coalesce(sp.ai_generation_credits_yearly, sp.ai_generation_credits, 0)
           else coalesce(sp.ai_generation_credits, 0)
         end,
         coalesce(us.ai_credit_period_start, us.started_at)
    into v_subscription_id, v_total_limit, v_period_start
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

  -- Only this billing period counts: unused credits do not carry over.
  select coalesce(sum(l.amount), 0)
    into v_used
    from public.ai_credit_ledger l
   where l.user_id = p_user_id
     and l.subscription_id = v_subscription_id
     and l.created_at >= v_period_start;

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

commit;
