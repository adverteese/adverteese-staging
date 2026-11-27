begin;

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

commit;
