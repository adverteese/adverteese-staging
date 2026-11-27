-- Security fixes found by reading the live database (read-only audit, Nov 2026).
-- Safe to run more than once. Nothing here deletes data.
--
--  1. Nobody can make themselves an admin by editing their own profile.
--  2. Job applications and CVs are no longer public (applicants can still apply).
--  3. The ad-results view and the names list stop leaking to the public.
--  4. Option B for ad approval, enforced by the database:
--       * free-plan clients cannot approve their own ads;
--       * clients on an active paid plan keep today's behaviour;
--       * nobody but an admin can feature an ad or change what was paid.
--  5. Exchange rates, rate limits and audit logs can no longer be edited by the public.
--  6. Stored platform secrets can no longer be read from the browser
--     (admins can still add or overwrite them).
-- Admins and the server (service role) keep full control throughout.

begin;

-- 1. Roles ----------------------------------------------------------------------------
create or replace function public.guard_profile_role_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- The system (signup, server functions) and admins may do anything.
  if auth.uid() is null or public.user_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role is distinct from 'user'::user_role then
      raise exception 'Only an administrator can set a role.' using errcode = '42501';
    end if;
  else
    if new.role is distinct from old.role or new.user_id is distinct from old.user_id then
      raise exception 'Only an administrator can change a role or an account link.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_role_changes on public.profiles;
create trigger guard_profile_role_changes
  before insert or update on public.profiles
  for each row execute function public.guard_profile_role_changes();

-- 2. Job applications and CVs --------------------------------------------------------
drop policy if exists "Allow public select on job_applications" on public.job_applications;
drop policy if exists "Admins can read job applications" on public.job_applications;
create policy "Admins can read job applications"
  on public.job_applications for select to authenticated
  using (public.user_is_admin());

-- Admins keep their own CV policies. Applicants can still upload.
drop policy if exists "Allow public read for job-applications" on storage.objects;
update storage.buckets
   set file_size_limit = 5242880,
       allowed_mime_types = array[
         'application/pdf',
         'application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
       ]
 where id = 'job-applications';

-- 3. Public views --------------------------------------------------------------------
-- Each business sees only its own ad results.
alter view public.ad_platform_metrics_latest set (security_invoker = true);

-- The names list now shows only people who already appear publicly (an approved ad or a
-- published blog post), the signed-in person themselves, admins and the server.
create or replace view public.advertiser_profiles as
select p.user_id, p.first_name, p.last_name, p.avatar_url, p.preferred_currency
from public.profiles p
where p.role is distinct from 'admin'::user_role
  and (
    p.user_id = auth.uid()
    or public.user_is_admin()
    or auth.role() = 'service_role'
    or exists (select 1 from public.ads a where a.user_id = p.user_id and a.status = 'approved')
    or exists (select 1 from public.blog_posts b where b.author_id = p.user_id and b.is_published = true)
  );

-- 4. Ad approval (Option B) ------------------------------------------------------------
create or replace function public.owner_has_active_paid_plan(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_subscriptions us
    join public.subscription_plans sp on sp.id = us.plan_id
    where us.user_id = p_user_id
      and us.status = 'active'
      and (us.expires_at is null or us.expires_at > now())
      and sp.tier::text <> 'free'
  );
$$;

create or replace function public.guard_ad_owner_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paused_from text;
begin
  -- System code (no signed-in person) and admins may change anything.
  if auth.uid() is null or public.user_is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.is_featured is true or new.featured_until is not null
       or new.featured_payment_status is not null or new.admin_override_expiry is true then
      raise exception 'Only an administrator can set that.' using errcode = '42501';
    end if;
    if new.status::text in ('rejected', 'expired', 'paused') then
      raise exception 'A new ad cannot start as "%".', new.status using errcode = '42501';
    end if;
    if new.status::text = 'approved' and not public.owner_has_active_paid_plan(auth.uid()) then
      raise exception 'Your plan needs an administrator to approve this ad.' using errcode = '42501';
    end if;
    return new;
  end if;

  -- Updates ---------------------------------------------------------------------
  if new.user_id is distinct from old.user_id
     or new.is_featured is distinct from old.is_featured
     or new.featured_until is distinct from old.featured_until
     or new.featured_days is distinct from old.featured_days
     or new.featured_payment_status is distinct from old.featured_payment_status
     or new.featured_payment_reference is distinct from old.featured_payment_reference
     or new.featured_purchased_at is distinct from old.featured_purchased_at
     or new.price_paid is distinct from old.price_paid
     or new.admin_override_expiry is distinct from old.admin_override_expiry then
    raise exception 'Only an administrator can change that.' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if new.status::text = 'draft' then
      null;                                                     -- withdraw an ad
    elsif new.status::text = 'paused' and old.status::text = 'approved' then
      null;                                                     -- pause a live ad
    elsif new.status::text = 'pending_approval' and old.status::text in ('draft', 'rejected') then
      null;                                                     -- ask for review
    elsif new.status::text = 'approved' and old.status::text <> 'rejected'
          and public.owner_has_active_paid_plan(auth.uid()) then
      -- Paid clients keep their current behaviour, except they cannot overturn a rejection.
      if old.status::text = 'paused' then
        select h.from_status into v_paused_from
          from public.ad_status_history h
         where h.ad_id = old.id and h.to_status = 'paused'
         order by h.created_at desc limit 1;
        if v_paused_from is distinct from 'approved' then
          raise exception 'Only an administrator can approve this ad.' using errcode = '42501';
        end if;
      end if;
    elsif new.status::text = 'approved' and old.status::text = 'paused' then
      -- Free-plan owners may only resume an ad that was approved before it was paused.
      select h.from_status into v_paused_from
        from public.ad_status_history h
       where h.ad_id = old.id and h.to_status = 'paused'
       order by h.created_at desc limit 1;
      if v_paused_from is distinct from 'approved' then
        raise exception 'Only an administrator can approve this ad.' using errcode = '42501';
      end if;
    else
      raise exception 'Only an administrator can change an ad to "%".', new.status using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_ad_owner_changes on public.ads;
create trigger guard_ad_owner_changes
  before insert or update on public.ads
  for each row execute function public.guard_ad_owner_changes();

-- 5. Exchange rates, rate limits, audit trails ------------------------------------------
-- Everyone may read exchange rates; only admins may change them.
drop policy if exists "System can update currency rates" on public.currency_rates;
drop policy if exists "Admins can change currency rates" on public.currency_rates;
create policy "Admins can change currency rates"
  on public.currency_rates for all to authenticated
  using (public.user_is_admin()) with check (public.user_is_admin());

-- Only the server touches rate limits (the server bypasses these rules).
drop policy if exists "System can manage rate limits" on public.rate_limits;

-- Unused table that anyone could read and edit.
drop policy if exists "System can manage ad metrics" on public.ad_performance_metrics;

-- Audit trails: entries come from the logging functions and the server only.
drop policy if exists "System can insert audit logs" on public.admin_action_audit;
drop policy if exists "System can insert audit logs" on public.security_audit_log;

-- 6. Stored secrets: admins may add or overwrite, but not read the secret value back ---------
drop policy if exists "Only admins can manage credentials" on public.secure_credentials;
drop policy if exists "Admins can add credentials" on public.secure_credentials;
drop policy if exists "Admins can overwrite credentials" on public.secure_credentials;
drop policy if exists "Admins can list credential names" on public.secure_credentials;

create policy "Admins can list credential names" on public.secure_credentials
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'::user_role));
create policy "Admins can add credentials" on public.secure_credentials
  for insert to authenticated
  with check (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'::user_role));
create policy "Admins can overwrite credentials" on public.secure_credentials
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'::user_role))
  with check (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'::user_role));

revoke all on public.secure_credentials from anon, authenticated;
grant select (id, credential_type, created_at, updated_at, created_by, last_rotated, is_active)
  on public.secure_credentials to authenticated;
grant insert, update on public.secure_credentials to authenticated;

commit;
