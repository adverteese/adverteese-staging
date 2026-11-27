begin;

alter table if exists public.subscription_plans
  add column if not exists supports_yearly boolean not null default false;

alter table if exists public.subscription_plans
  add column if not exists price_yearly numeric(12,2);

alter table if exists public.subscription_plans
  add column if not exists ai_generation_credits_yearly numeric(12,2);

update public.subscription_plans
set
  supports_yearly = case when tier = 'free' then false else true end,
  price_yearly = case
    when tier = 'free' then null
    else coalesce(price_yearly, price * 12)
  end,
  ai_generation_credits_yearly = case
    when tier = 'free' then null
    else coalesce(ai_generation_credits_yearly, ai_generation_credits * 12)
  end;

commit;
