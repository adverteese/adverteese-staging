begin;

alter table if exists public.subscription_plans
  add column if not exists ai_generation_credits numeric(12,2) not null default 0;

create table if not exists public.ai_credit_ledger (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid references public.user_subscriptions(id) on delete cascade,
  credit_type text not null check (credit_type in ('text', 'image', 'video')),
  amount numeric(12,4) not null check (amount > 0),
  description text,
  created_at timestamptz not null default now()
);

comment on table public.ai_credit_ledger is 'Ledger of AI generation credit consumption per subscription.';

create index if not exists ai_credit_ledger_user_idx
  on public.ai_credit_ledger (user_id, subscription_id, credit_type);

alter table public.ai_credit_ledger enable row level security;

create policy "Users can read their AI credit ledger"
  on public.ai_credit_ledger
  for select
  using (auth.uid() = user_id);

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

  select coalesce(sum(amount), 0)
    into v_used
    from public.ai_credit_ledger
   where user_id = p_user_id
     and (subscription_id = v_subscription_id or (subscription_id is null and v_subscription_id is null));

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
