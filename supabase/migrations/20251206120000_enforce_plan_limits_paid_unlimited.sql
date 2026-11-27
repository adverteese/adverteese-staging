-- Ensure paid plans are not subject to publishing platform limits.
-- Free plans still enforce their configured max_platforms.
create or replace function public.enforce_plan_limits(
  p_platform_count integer,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_max_platforms integer;
  v_plan_tier text;
  v_jwt_role text;
begin
  -- Bypass limits for service role invocations
  begin
    v_jwt_role := coalesce(auth.role(), (current_setting('request.jwt.claims', true)::jsonb ->> 'role'));
  exception
    when others then
      v_jwt_role := null;
  end;

  if v_jwt_role = 'service_role' then
    return true;
  end if;

  -- Skip limit checks when no user context is available
  if p_user_id is null then
    return true;
  end if;

  -- Allow admins and sub-admins to bypass plan limits
  select role
    into v_role
  from public.profiles
  where user_id = p_user_id
  limit 1;

  if v_role in ('admin', 'sub_admin') then
    return true;
  end if;

  -- Look up the most recent active subscription for limit enforcement
  select sp.max_platforms, sp.tier
    into v_max_platforms, v_plan_tier
  from public.user_subscriptions us
  join public.subscription_plans sp
    on sp.id = us.plan_id
  where us.user_id = p_user_id
    and us.status = 'active'
  order by us.created_at desc
  limit 1;

  -- If no plan metadata, allow publishing
  if v_plan_tier is null then
    return true;
  end if;

  -- Paid plans (non-free tiers) are unlimited
  if v_plan_tier <> 'free' then
    return true;
  end if;

  -- If no configured limit, allow publishing
  if v_max_platforms is null then
    return true;
  end if;

  -- Enforce platform limit for free tier
  if coalesce(p_platform_count, 0) > v_max_platforms then
    raise exception
      using errcode = 'P0001',
            message = 'Publishing limits exceeded for current subscription plan';
  end if;

  return true;
end;
$$;
