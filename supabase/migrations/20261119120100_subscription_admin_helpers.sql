-- Keeps plan management simple for admins.
--  * Extending the end date of a lapsed paid plan brings it back to "active".
--  * A client never ends up with a paid plan and a leftover temporary Free plan both active.
-- Nothing here deletes data.

begin;

create or replace function public.reactivate_extended_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'expired'
     and new.status = 'expired'
     and new.expires_at is not null
     and new.expires_at > now()
     and new.expires_at is distinct from old.expires_at
     and exists (select 1 from public.subscription_plans sp where sp.id = new.plan_id and sp.tier::text <> 'free') then
    new.status := 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists reactivate_extended_subscription on public.user_subscriptions;
create trigger reactivate_extended_subscription
  before update on public.user_subscriptions
  for each row execute function public.reactivate_extended_subscription();

create or replace function public.retire_free_plan_when_paid_is_active()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'active'
     and exists (select 1 from public.subscription_plans sp where sp.id = new.plan_id and sp.tier::text <> 'free') then
    update public.user_subscriptions us
       set status = 'expired', updated_at = now()
      from public.subscription_plans sp
     where sp.id = us.plan_id
       and sp.tier::text = 'free'
       and us.user_id = new.user_id
       and us.status = 'active'
       and us.id <> new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists retire_free_plan_when_paid_is_active on public.user_subscriptions;
create trigger retire_free_plan_when_paid_is_active
  after insert or update of status, expires_at on public.user_subscriptions
  for each row execute function public.retire_free_plan_when_paid_is_active();

commit;
