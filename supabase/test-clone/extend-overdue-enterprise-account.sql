-- ONE-OFF DATA FIX (not a migration; run once by hand, in the live SQL Editor, after review).
-- Extends the end date of any Enterprise plan that is marked "active" but already past its end
-- date, by one year, so that test account stays on Enterprise instead of being moved to Free.
-- It changes only the end date of those rows. It touches no other account and no other plan.
-- Step 1 shows what would change. Step 2 makes the change. Run step 1 first.

-- Step 1: look first (changes nothing).
select us.id as subscription_id, us.status, us.expires_at as current_end_date, now() + interval '1 year' as new_end_date
from public.user_subscriptions us
join public.subscription_plans sp on sp.id = us.plan_id
where sp.tier::text = 'enterprise' and us.status = 'active' and us.expires_at is not null and us.expires_at <= now();

-- Step 2: make the change (run only if step 1 shows exactly the rows you expect).
update public.user_subscriptions us
   set expires_at = now() + interval '1 year', updated_at = now()
  from public.subscription_plans sp
 where sp.id = us.plan_id
   and sp.tier::text = 'enterprise' and us.status = 'active'
   and us.expires_at is not null and us.expires_at <= now();
