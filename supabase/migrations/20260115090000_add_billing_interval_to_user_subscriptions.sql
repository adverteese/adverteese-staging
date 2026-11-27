begin;

alter table if exists public.user_subscriptions
  add column if not exists billing_interval text not null default 'monthly'
  check (billing_interval in ('monthly', 'yearly'));

update public.user_subscriptions
set billing_interval = coalesce(billing_interval, 'monthly');

commit;
