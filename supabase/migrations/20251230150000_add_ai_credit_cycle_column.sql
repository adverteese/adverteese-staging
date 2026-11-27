alter table if exists public.subscription_plans
  add column if not exists ai_credit_cycle text not null default 'monthly'
  check (ai_credit_cycle in ('monthly', 'yearly'));
