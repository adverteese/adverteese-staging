-- Adverteese's own records for the learning (Impact Dataset).
--   1. profiles.tracking_status: does the business have result tracking?
--   2. ad_daily_site_stats: views/clicks per day on Adverteese's ads page.
--   3. ad_status_history: every approval/rejection/pause, with who and why.
--   4. ad_edit_history: what clients change after Anabel drafts the ad.
-- All writes happen through triggers or the existing metrics function, so no
-- screen or edge function can forget to record them. Owners read their own
-- rows; admins read all; nobody writes directly.

begin;

-- 1. Tracking status ---------------------------------------------------------
alter table public.profiles
  add column if not exists tracking_status text not null default 'not_sure';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_tracking_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_tracking_status_check
      check (tracking_status in ('set_up', 'not_set_up', 'not_sure'));
  end if;
end $$;

-- 2. Daily record of views/clicks on Adverteese ------------------------------
create table if not exists public.ad_daily_site_stats (
  ad_id uuid not null references public.ads(id) on delete cascade,
  day date not null,
  views integer not null default 0,
  clicks integer not null default 0,
  call_taps integer not null default 0,
  email_taps integer not null default 0,
  constraint ad_daily_site_stats_pkey primary key (ad_id, day)
);

alter table public.ad_daily_site_stats enable row level security;

drop policy if exists "Owners read their ad daily stats" on public.ad_daily_site_stats;
create policy "Owners read their ad daily stats"
  on public.ad_daily_site_stats for select to authenticated
  using (
    exists (select 1 from public.ads a where a.id = ad_id and a.user_id = auth.uid())
  );

drop policy if exists "Admins read all ad daily stats" on public.ad_daily_site_stats;
create policy "Admins read all ad daily stats"
  on public.ad_daily_site_stats for select to authenticated
  using (public.user_is_admin());

create or replace function public.increment_ad_metrics(
  ad_id uuid,
  view_increment integer default 0,
  click_increment integer default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer := coalesce(view_increment, 0);
  c integer := coalesce(click_increment, 0);
begin
  if ad_id is null then
    raise exception 'ad_id is required';
  end if;

  if v = 0 and c = 0 then
    return;
  end if;

  update public.ads
  set
    views_count = greatest(0, coalesce(views_count, 0) + v),
    clicks_count = greatest(0, coalesce(clicks_count, 0) + c),
    updated_at = timezone('utc', now())
  where id = increment_ad_metrics.ad_id;

  if not found then
    raise warning 'increment_ad_metrics: ad % not found', ad_id;
    return;
  end if;

  -- Same numbers, also kept per day so trends can be seen.
  insert into public.ad_daily_site_stats (ad_id, day, views, clicks)
  values (
    increment_ad_metrics.ad_id,
    (timezone('utc', now()))::date,
    greatest(0, v),
    greatest(0, c)
  )
  on conflict on constraint ad_daily_site_stats_pkey do update
  set
    views = greatest(0, public.ad_daily_site_stats.views + v),
    clicks = greatest(0, public.ad_daily_site_stats.clicks + c);
end;
$$;

-- Visitors tapping the phone or email on an Adverteese ad page. Works for
-- businesses with no website at all. Only approved ads can be counted.
create or replace function public.record_ad_contact_tap(
  p_ad_id uuid,
  p_kind text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_ad_id is null or p_kind not in ('call', 'email') then
    return;
  end if;
  if not exists (
    select 1 from public.ads a where a.id = p_ad_id and a.status = 'approved'
  ) then
    return;
  end if;

  insert into public.ad_daily_site_stats (ad_id, day, call_taps, email_taps)
  values (
    p_ad_id,
    (timezone('utc', now()))::date,
    case when p_kind = 'call' then 1 else 0 end,
    case when p_kind = 'email' then 1 else 0 end
  )
  on conflict on constraint ad_daily_site_stats_pkey do update
  set
    call_taps = public.ad_daily_site_stats.call_taps + (case when p_kind = 'call' then 1 else 0 end),
    email_taps = public.ad_daily_site_stats.email_taps + (case when p_kind = 'email' then 1 else 0 end);
end;
$$;

revoke all on function public.record_ad_contact_tap(uuid, text) from public;
grant execute on function public.record_ad_contact_tap(uuid, text) to anon, authenticated, service_role;

-- 3. Approval history --------------------------------------------------------
create table if not exists public.ad_status_history (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references public.ads(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists ad_status_history_ad_idx
  on public.ad_status_history (ad_id, created_at);

alter table public.ad_status_history enable row level security;

drop policy if exists "Owners read their ad status history" on public.ad_status_history;
create policy "Owners read their ad status history"
  on public.ad_status_history for select to authenticated
  using (
    exists (select 1 from public.ads a where a.id = ad_id and a.user_id = auth.uid())
  );

drop policy if exists "Admins read all ad status history" on public.ad_status_history;
create policy "Admins read all ad status history"
  on public.ad_status_history for select to authenticated
  using (public.user_is_admin());

create or replace function public.log_ad_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ad_status_history (ad_id, from_status, to_status, changed_by)
    values (new.id, null, new.status::text, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.ad_status_history (ad_id, from_status, to_status, changed_by, reason)
    values (
      new.id,
      old.status::text,
      new.status::text,
      auth.uid(),
      case when new.status::text = 'rejected' then new.rejection_reason end
    );
  end if;
  return new;
end;
$$;

drop trigger if exists log_ad_status_change on public.ads;
create trigger log_ad_status_change
  after insert or update of status on public.ads
  for each row execute function public.log_ad_status_change();

-- 4. Edit history ------------------------------------------------------------
create table if not exists public.ad_edit_history (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references public.ads(id) on delete cascade,
  edited_by uuid,
  edited_by_admin boolean not null default false,
  changed_fields text[] not null,
  before_values jsonb not null,
  after_values jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists ad_edit_history_ad_idx
  on public.ad_edit_history (ad_id, created_at);

alter table public.ad_edit_history enable row level security;

drop policy if exists "Owners read their ad edit history" on public.ad_edit_history;
create policy "Owners read their ad edit history"
  on public.ad_edit_history for select to authenticated
  using (
    exists (select 1 from public.ads a where a.id = ad_id and a.user_id = auth.uid())
  );

drop policy if exists "Admins read all ad edit history" on public.ad_edit_history;
create policy "Admins read all ad edit history"
  on public.ad_edit_history for select to authenticated
  using (public.user_is_admin());

create or replace function public.log_ad_edit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed text[] := '{}';
  before_vals jsonb := '{}'::jsonb;
  after_vals jsonb := '{}'::jsonb;
begin
  -- Only edits made by a signed-in person. Sync jobs and system updates
  -- (no signed-in user) are not client edits.
  if auth.uid() is null then
    return new;
  end if;

  if new.title is distinct from old.title then
    changed := array_append(changed, 'title'::text);
    before_vals := before_vals || jsonb_build_object('title', old.title);
    after_vals := after_vals || jsonb_build_object('title', new.title);
  end if;
  if new.description is distinct from old.description then
    changed := array_append(changed, 'description'::text);
    before_vals := before_vals || jsonb_build_object('description', old.description);
    after_vals := after_vals || jsonb_build_object('description', new.description);
  end if;
  if new.cta_text is distinct from old.cta_text then
    changed := array_append(changed, 'cta_text'::text);
    before_vals := before_vals || jsonb_build_object('cta_text', old.cta_text);
    after_vals := after_vals || jsonb_build_object('cta_text', new.cta_text);
  end if;
  if new.cta_url is distinct from old.cta_url then
    changed := array_append(changed, 'cta_url'::text);
    before_vals := before_vals || jsonb_build_object('cta_url', old.cta_url);
    after_vals := after_vals || jsonb_build_object('cta_url', new.cta_url);
  end if;
  if new.objective is distinct from old.objective then
    changed := array_append(changed, 'objective'::text);
    before_vals := before_vals || jsonb_build_object('objective', old.objective::text);
    after_vals := after_vals || jsonb_build_object('objective', new.objective::text);
  end if;
  if new.budget is distinct from old.budget then
    changed := array_append(changed, 'budget'::text);
    before_vals := before_vals || jsonb_build_object('budget', old.budget);
    after_vals := after_vals || jsonb_build_object('budget', new.budget);
  end if;
  if new.services is distinct from old.services then
    changed := array_append(changed, 'services'::text);
    before_vals := before_vals || jsonb_build_object('services', to_jsonb(old.services));
    after_vals := after_vals || jsonb_build_object('services', to_jsonb(new.services));
  end if;
  if new.target_audience is distinct from old.target_audience then
    changed := array_append(changed, 'target_audience'::text);
    before_vals := before_vals || jsonb_build_object('target_audience', old.target_audience);
    after_vals := after_vals || jsonb_build_object('target_audience', new.target_audience);
  end if;

  if coalesce(array_length(changed, 1), 0) = 0 then
    return new;
  end if;

  insert into public.ad_edit_history
    (ad_id, edited_by, edited_by_admin, changed_fields, before_values, after_values)
  values (
    new.id,
    auth.uid(),
    auth.uid() <> new.user_id and public.user_is_admin(),
    changed,
    before_vals,
    after_vals
  );
  return new;
end;
$$;

drop trigger if exists log_ad_edit on public.ads;
create trigger log_ad_edit
  after update on public.ads
  for each row execute function public.log_ad_edit();

commit;
