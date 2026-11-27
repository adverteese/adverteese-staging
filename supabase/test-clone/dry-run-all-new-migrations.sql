-- =====================================================================
-- DRY RUN OF ALL NEW DATABASE CHANGES. NOTHING IS KEPT.
-- Runs every new change in order inside one transaction, then ROLLS BACK,
-- so the database ends exactly as it started. If a change would fail on
-- your real database, it fails here, harmlessly, and tells you which one.
-- Safe to run on live; it changes nothing. Do not edit it.
-- If any step shows a red error, stop and send me the message. The
-- unfinished transaction is discarded automatically when you close the editor.
-- =====================================================================
begin;


-- ---- 20261015120000_add_ad_compliance_flags_column.sql ----
-- Adds a column to store the result of the deterministic ad-copy checks
-- (forbidden-claim scan + platform character-limit flags) so the admin
-- approval screen can show what was flagged, instead of a human having to
-- guess or re-check it by eye.
-- Run via `supabase db push` (local) or through the deployment pipeline.


alter table public.ads
  add column if not exists compliance_flags jsonb not null default '{}'::jsonb;

comment on column public.ads.compliance_flags is
  'Result of the deterministic ad-copy checks (claimIssues, lengthIssues, passed, checkedAt) plus the trust-tier decision (trustTier: fastLaneEligible, billingMode, approvedCount, rejectedCount) that decided whether this ad was offered the fast lane. Informational/audit only — does not itself block saving an ad, and fastLaneEligible never means it was auto-published.';



-- ---- 20261027230000_create_support_tickets.sql ----
-- Real support tickets for the in-app Support page (replaces the mock form).
-- Clients can create tickets (through the create-support-ticket function) and
-- read only their own. Only the service role (admin tooling / edge functions)
-- can change a ticket's status.

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contact_email text not null,
  subject text not null check (char_length(subject) between 1 and 200),
  description text not null check (char_length(description) between 1 and 5000),
  category text not null default 'other'
    check (category in ('technical', 'billing', 'account', 'ads', 'feature', 'other')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user_created
  on public.support_tickets (user_id, created_at desc);
create index if not exists idx_support_tickets_status_created
  on public.support_tickets (status, created_at desc);

alter table public.support_tickets enable row level security;

drop policy if exists "Users can read their own support tickets"
  on public.support_tickets;
create policy "Users can read their own support tickets"
  on public.support_tickets
  for select
  to authenticated
  using (auth.uid() = user_id);

-- No insert/update/delete policies on purpose: tickets are created only by
-- the create-support-ticket edge function (service role), which validates
-- and rate-limits the input.

create or replace function public.set_support_tickets_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
before update on public.support_tickets
for each row
execute function public.set_support_tickets_updated_at();

comment on table public.support_tickets is
  'Client support requests from the in-app Support page. Created by the create-support-ticket function; status is changed by admin tooling.';



-- ---- 20261027233000_support_tickets_admin_access.sql ----
-- Lets admins see every support ticket and change its status from the admin
-- Support Tickets page. Clients still only see their own tickets.
-- Uses the same public.user_is_admin() helper as the profiles policy.

drop policy if exists "Admins can read all support tickets"
  on public.support_tickets;
create policy "Admins can read all support tickets"
  on public.support_tickets
  for select
  to authenticated
  using (public.user_is_admin());

drop policy if exists "Admins can update support tickets"
  on public.support_tickets;
create policy "Admins can update support tickets"
  on public.support_tickets
  for update
  to authenticated
  using (public.user_is_admin())
  with check (public.user_is_admin());



-- ---- 20261028170000_enable_rls_on_exposed_tables.sql ----
-- Fixes two "RLS Disabled in Public" critical findings from the Supabase
-- Security Advisor. With row-level security off, anyone holding the site's
-- public API key could read or change these tables directly.
--
-- Deliberately NOT touched here (need a separate decision/test):
--   * public.langchain_chat_histories  (not used by this codebase; may belong
--     to the n8n workflow - confirm before locking)
--   * public.advertiser_profiles view  (SECURITY DEFINER; public ad pages
--     read it, so changing it needs a test)

-- 1. Internal publishing-failure alerts. Only the monitor-platform-publish-
--    failures edge function (service role, which bypasses RLS) uses this
--    table. No policies on purpose: clients and anonymous visitors get no
--    access at all.
alter table public.platform_publish_failure_alerts enable row level security;

-- 2. Per-user settings (Settings page reads and upserts the user's own row by
--    user_id). Each signed-in user may see and change only their own row.
do $$
begin
  if to_regclass('public.user_preferences') is not null then
    execute 'alter table public.user_preferences enable row level security';

    execute 'drop policy if exists "Users manage their own preferences" on public.user_preferences';
    execute $policy$
      create policy "Users manage their own preferences"
        on public.user_preferences
        for all
        to authenticated
        using (auth.uid() = user_id)
        with check (auth.uid() = user_id)
    $policy$;
  end if;
end;
$$;



-- ---- 20261028171500_enable_rls_on_langchain_chat_histories.sql ----
-- Fixes the third "RLS Disabled in Public" critical finding from the Supabase
-- Security Advisor. Nothing in this codebase reads or writes this table, and
-- the n8n workflows connect straight to the database (Postgres credential)
-- rather than through the public API, so locking it from the public API
-- should not affect them. No policies on purpose: the public API (anon /
-- signed-in users) gets no access at all.
--
-- To undo: alter table public.langchain_chat_histories disable row level security;

do $$
begin
  if to_regclass('public.langchain_chat_histories') is not null then
    execute 'alter table public.langchain_chat_histories enable row level security';
  end if;
end;
$$;



-- ---- 20261028180000_add_audience_demographics.sql ----
-- Real audience data (age band + gender) reported by each ad platform, kept per
-- platform. Aggregate counts only, no individuals. Private to the ad owner and
-- admins; never exposed publicly. Written by sync-ad-platform-analytics.

create table if not exists public.ad_platform_demographics_current (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.ad_platform_publications(id) on delete cascade,
  ad_id uuid not null references public.ads(id) on delete cascade,
  platform public.publishing_platform not null,
  dimension text not null check (dimension in ('age', 'gender')),
  bucket text not null,
  impressions numeric not null default 0,
  clicks numeric not null default 0,
  spend numeric not null default 0,
  reach numeric not null default 0,
  fetched_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  unique (publication_id, dimension, bucket)
);

create index if not exists idx_ad_platform_demographics_current_ad_id
  on public.ad_platform_demographics_current (ad_id);

alter table public.ad_platform_demographics_current enable row level security;
grant select on public.ad_platform_demographics_current to authenticated;

drop policy if exists "Ad owners can read their audience data"
  on public.ad_platform_demographics_current;
create policy "Ad owners can read their audience data"
  on public.ad_platform_demographics_current
  for select
  to authenticated
  using (
    exists (
      select 1 from public.ads
      where ads.id = ad_platform_demographics_current.ad_id
        and ads.user_id = auth.uid()
    )
  );

drop policy if exists "Admins can read all audience data"
  on public.ad_platform_demographics_current;
create policy "Admins can read all audience data"
  on public.ad_platform_demographics_current
  for select
  to authenticated
  using (public.user_is_admin());



-- ---- 20261101120000_add_public_audience_label_opt_in.sql ----
-- Public "Popular with ages 25-34" label on an ad's page.
--
-- Off by default. The ad's owner opts in per ad. The label text itself is only
-- ever written by the analytics sync (service role) or an admin, so an owner
-- cannot type their own text onto a public page. The consent time is set by the
-- database, not by the browser, so it is a truthful record.


alter table public.ads
  add column if not exists show_audience_label boolean not null default false,
  add column if not exists audience_label_consent_at timestamptz,
  add column if not exists audience_label text;

create or replace function public.guard_ad_audience_label()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.user_is_admin() then
      new.audience_label := null;
    end if;
    new.audience_label_consent_at :=
      case when new.show_audience_label then now() else null end;
  else
    -- Only the sync job (no signed-in user) or an admin may change the text.
    if auth.uid() is not null and not public.user_is_admin() then
      new.audience_label := old.audience_label;
    end if;
    -- Consent time follows the switch.
    if new.show_audience_label is distinct from old.show_audience_label then
      new.audience_label_consent_at :=
        case when new.show_audience_label then now() else null end;
    else
      new.audience_label_consent_at := old.audience_label_consent_at;
    end if;
  end if;

  -- Switched off means nothing is shown, whoever made the change.
  if not new.show_audience_label then
    new.audience_label := null;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_ad_audience_label on public.ads;
create trigger guard_ad_audience_label
  before insert or update on public.ads
  for each row execute function public.guard_ad_audience_label();



-- ---- 20261101135000_capture_adverteese_signals.sql ----
-- Adverteese's own records for the learning (Impact Dataset).
--   1. profiles.tracking_status: does the business have result tracking?
--   2. ad_daily_site_stats: views/clicks per day on Adverteese's ads page.
--   3. ad_status_history: every approval/rejection/pause, with who and why.
--   4. ad_edit_history: what clients change after Anabel drafts the ad.
-- All writes happen through triggers or the existing metrics function, so no
-- screen or edge function can forget to record them. Owners read their own
-- rows; admins read all; nobody writes directly.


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



-- ---- 20261101140000_create_ad_impact_dataset.sql ----
-- Impact Dataset: one private row per ad that lines up
--   1. what Adverteese chose and what happened to the ad on Adverteese's side
--      (its own records: wording, goal, quality score, principles, edits,
--      approval history, enquiries, daily views),
--   2. how it performed on Adverteese's own ads page, and
--   3. how it performed on the other platforms (totals).
--
-- Adverteese's own records come first. Platform numbers are the supporting
-- part, because platforms limit what they share. Read-only; stores nothing.
-- Owners see their own ads, admins see all.
-- Needs 20261101135000_capture_adverteese_signals.sql applied first.


drop view if exists public.ad_impact_dataset;

create view public.ad_impact_dataset
with (security_invoker = true) as
select
  a.id as ad_id,
  a.user_id,
  a.created_at,
  a.status,

  -- What Adverteese chose and made (own records)
  a.objective,
  a.budget,
  a.cta_text,
  (
    nullif(btrim(coalesce(a.cta_url, '')), '') is not null
    or nullif(btrim(coalesce(a.social_links ->> 'website', '')), '') is not null
  ) as has_website,
  a.is_ai_generated,
  a.category_id,
  a.target_audience as intended_audience,
  a.publishing_platforms,
  char_length(coalesce(a.title, '')) as title_length,
  char_length(coalesce(a.description, '')) as description_length,
  exists (
    select 1 from public.ad_images i
    where i.ad_id = a.id and i.media_type = 'video'
  ) as has_video,
  (select count(*) from public.ad_images i where i.ad_id = a.id) as media_count,
  nullif(a.compliance_flags #>> '{pipeline,evaluation,overall_heuristic_score}', '')::numeric
    as quality_score,
  case
    when jsonb_typeof(a.compliance_flags #> '{pipeline,strategy,applied_evidence}') = 'array'
    then (
      select array_agg(e ->> 'principle')
      from jsonb_array_elements(a.compliance_flags #> '{pipeline,strategy,applied_evidence}') e
      where e ->> 'principle' is not null
    )
  end as principles_applied,
  a.rejection_reason,
  coalesce(
    (select p.tracking_status from public.profiles p where p.user_id = a.user_id),
    'not_sure'
  ) as tracking_status,

  -- Approval and edit history (own records)
  hist.submitted_at,
  hist.approved_at,
  case when hist.approved_at is not null and hist.submitted_at is not null
    then round(extract(epoch from (hist.approved_at - hist.submitted_at)) / 3600, 1)
  end as hours_to_approval,
  coalesce(hist.times_rejected, 0) as times_rejected,
  coalesce(edits.edit_count, 0) as edit_count,
  edits.fields_edited,

  -- On Adverteese's own ads page
  a.views_count as adverteese_views,
  a.clicks_count as adverteese_clicks,
  case when a.views_count > 0
    then round(a.clicks_count::numeric / a.views_count * 100, 2)
  end as adverteese_click_rate,
  coalesce(site7.views, 0) as adverteese_views_7d,
  coalesce(site7.clicks, 0) as adverteese_clicks_7d,
  coalesce(enq.enquiries, 0) as adverteese_enquiries,
  coalesce(taps.call_taps, 0) as adverteese_call_taps,
  coalesce(taps.email_taps, 0) as adverteese_email_taps,

  -- On the other platforms (totals across everywhere it is live)
  coalesce(p.platforms_live, 0) as platforms_live,
  coalesce(p.platforms_failed, 0) as platforms_failed,
  coalesce(p.impressions, 0) as platform_impressions,
  coalesce(p.clicks, 0) as platform_clicks,
  coalesce(p.spend, 0) as platform_spend,
  coalesce(p.conversions, 0) as platform_conversions,
  coalesce(p.reach, 0) as platform_reach,
  -- Which route the ad ran on: Adverteese's own ad accounts (paid from the
  -- wallet), the business's own connected accounts, or both.
  (
    select case
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'platform_wallet') > 0
       and count(*) filter (where pub.metadata ->> 'billing_mode' = 'connected_account') > 0
        then 'both'
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'platform_wallet') > 0
        then 'adverteese_accounts'
      when count(*) filter (where pub.metadata ->> 'billing_mode' = 'connected_account') > 0
        then 'own_account'
    end
    from public.ad_platform_publications pub
    where pub.ad_id = a.id
  ) as ran_on,
  best.platform::text as best_platform,
  best.click_rate as best_platform_click_rate
from public.ads a
left join lateral (
  select
    min(h.created_at) filter (where h.to_status = 'pending_approval') as submitted_at,
    min(h.created_at) filter (where h.to_status = 'approved') as approved_at,
    count(*) filter (where h.to_status = 'rejected') as times_rejected
  from public.ad_status_history h
  where h.ad_id = a.id
) hist on true
left join lateral (
  select
    count(*) as edit_count,
    (
      select array_agg(distinct f)
      from public.ad_edit_history e2, unnest(e2.changed_fields) f
      where e2.ad_id = a.id
    ) as fields_edited
  from public.ad_edit_history e
  where e.ad_id = a.id
) edits on true
left join lateral (
  select sum(s.views) as views, sum(s.clicks) as clicks
  from public.ad_daily_site_stats s
  where s.ad_id = a.id and s.day >= (timezone('utc', now()))::date - 6
) site7 on true
left join lateral (
  select count(*) as enquiries from public.messages m where m.ad_id = a.id
) enq on true
left join lateral (
  select sum(s.call_taps) as call_taps, sum(s.email_taps) as email_taps
  from public.ad_daily_site_stats s
  where s.ad_id = a.id
) taps on true
left join lateral (
  select
    count(*) as platforms_live,
    sum(m.impressions) as impressions,
    sum(m.clicks) as clicks,
    sum(m.spend) as spend,
    sum(m.conversions) as conversions,
    sum(m.reach) as reach,
    (
      select count(*) from public.ad_platform_publications pub
      where pub.ad_id = a.id and pub.status = 'failed'
    ) as platforms_failed
  from public.ad_platform_metrics_latest m
  where m.ad_id = a.id
) p on true
left join lateral (
  -- Best platform by share of people who clicked, once it has enough views
  -- (100 impressions) for the comparison to mean something.
  select
    m.platform,
    round(m.clicks::numeric / m.impressions * 100, 2) as click_rate
  from public.ad_platform_metrics_latest m
  where m.ad_id = a.id and m.impressions >= 100
  order by m.clicks::numeric / m.impressions desc
  limit 1
) best on true
where a.user_id = auth.uid()
  or public.user_is_admin()
  -- The weekly Analyst (service role) reads every business, one at a time.
  or auth.role() = 'service_role';

comment on view public.ad_impact_dataset is
  'One private row per ad: what Adverteese chose and recorded, how it did on Adverteese, how it did on other platforms. Feeds the What worked card and the learning.';

grant select on public.ad_impact_dataset to authenticated;
grant select on public.ad_impact_dataset to service_role;



-- ---- 20261101150000_create_learning_lessons.sql ----
-- Lessons Anabel has learned about one business from its OWN past ads.
-- Written only by the weekly Analyst (service role). A business reads its own
-- lessons; admins read all. Lessons are deleted with the account.


create table if not exists public.learning_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  kind text not null,
  lesson text not null,
  ads_compared integer not null,
  evidence jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint learning_lessons_user_key unique (user_id, key)
);

create index if not exists learning_lessons_user_active_idx
  on public.learning_lessons (user_id, is_active, updated_at desc);

alter table public.learning_lessons enable row level security;

drop policy if exists "Users read their own lessons" on public.learning_lessons;
create policy "Users read their own lessons"
  on public.learning_lessons for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Admins read all lessons" on public.learning_lessons;
create policy "Admins read all lessons"
  on public.learning_lessons for select to authenticated
  using (public.user_is_admin());



-- ---- 20261102120000_lessons_user_controls.sql ----
-- Each person decides which lessons Anabel may use in their new ads.
-- They can switch a lesson on or off; they can change nothing else about it.


alter table public.learning_lessons
  add column if not exists use_in_ads boolean not null default true;

-- Column-level permission: a signed-in person may update only use_in_ads.
revoke update on public.learning_lessons from authenticated;
grant update (use_in_ads) on public.learning_lessons to authenticated;

drop policy if exists "Users switch their own lessons" on public.learning_lessons;
create policy "Users switch their own lessons"
  on public.learning_lessons for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());



-- ---- 20261104120000_ad_source_tracking.sql ----
-- Where visits to an Adverteese ad page come from.
-- Every shareable link can carry ?from=facebook (or whatsapp, email, ...).
-- The ad page reports that label here, so each business can see which
-- places they shared their ad actually sent people.
-- Counted per ad, per day, per source. Only approved ads are counted and the
-- label is cleaned so it can only be a short word.


create table if not exists public.ad_daily_source_stats (
  ad_id uuid not null references public.ads(id) on delete cascade,
  day date not null,
  source text not null,
  views integer not null default 0,
  constraint ad_daily_source_stats_pkey primary key (ad_id, day, source)
);

alter table public.ad_daily_source_stats enable row level security;

drop policy if exists "Owners read their ad source stats" on public.ad_daily_source_stats;
create policy "Owners read their ad source stats"
  on public.ad_daily_source_stats for select to authenticated
  using (
    exists (select 1 from public.ads a where a.id = ad_id and a.user_id = auth.uid())
  );

drop policy if exists "Admins read all ad source stats" on public.ad_daily_source_stats;
create policy "Admins read all ad source stats"
  on public.ad_daily_source_stats for select to authenticated
  using (public.user_is_admin());

create or replace function public.record_ad_source_visit(
  p_ad_id uuid,
  p_source text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := left(regexp_replace(lower(coalesce(p_source, '')), '[^a-z0-9_-]', '', 'g'), 24);
begin
  if p_ad_id is null or clean = '' then
    return;
  end if;
  if not exists (
    select 1 from public.ads a where a.id = p_ad_id and a.status = 'approved'
  ) then
    return;
  end if;

  insert into public.ad_daily_source_stats (ad_id, day, source, views)
  values (p_ad_id, (timezone('utc', now()))::date, clean, 1)
  on conflict on constraint ad_daily_source_stats_pkey do update
  set views = public.ad_daily_source_stats.views + 1;
end;
$$;

revoke all on function public.record_ad_source_visit(uuid, text) from public;
grant execute on function public.record_ad_source_visit(uuid, text) to anon, authenticated, service_role;



-- ---- 20261104130000_app_feature_switches.sql ----
-- On/off switches an admin can flip without a code change.
-- First switch: "planning_steps" (the Planner, Strategist and Checker that
-- run when Anabel makes an ad). No row means "on".


create table if not exists public.app_feature_switches (
  key text primary key,
  enabled boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.app_feature_switches enable row level security;

drop policy if exists "Admins read feature switches" on public.app_feature_switches;
create policy "Admins read feature switches"
  on public.app_feature_switches for select to authenticated
  using (public.user_is_admin());

drop policy if exists "Admins add feature switches" on public.app_feature_switches;
create policy "Admins add feature switches"
  on public.app_feature_switches for insert to authenticated
  with check (public.user_is_admin());

drop policy if exists "Admins change feature switches" on public.app_feature_switches;
create policy "Admins change feature switches"
  on public.app_feature_switches for update to authenticated
  using (public.user_is_admin())
  with check (public.user_is_admin());

insert into public.app_feature_switches (key, enabled)
values ('planning_steps', true)
on conflict (key) do nothing;



-- ---- 20261105120000_plan_prices_gbp.sql ----
-- Pound prices for UK customers. The existing price columns stay as the
-- dollar prices shown to and charged for everyone outside the UK.
-- Basic £25 and Premium £85 a month (yearly = 10 months). Enterprise is
-- "on request" and has no listed price. Only fills empty values, so any
-- price an admin has already typed in is kept.


alter table public.subscription_plans
  add column if not exists price_gbp numeric(12,2),
  add column if not exists price_yearly_gbp numeric(12,2);

update public.subscription_plans
set price_gbp = 25, price_yearly_gbp = 250
where tier = 'basic' and price_gbp is null;

update public.subscription_plans
set price_gbp = 85, price_yearly_gbp = 850
where tier = 'premium' and price_gbp is null;



-- ---- 20261105130000_expire_lapsed_subscriptions.sql ----
-- When a paid plan runs out and is not renewed:
--   * the paid plan is marked "expired" (it stays on record and keeps any unused AI credits),
--   * the client is moved onto the Free plan so paid features stop working,
--   * paying again brings back the SAME plan record, so unused credits come back with it.
-- Nothing here deletes anything.


-- 1. Mark lapsed paid plans as expired and make sure the client has a Free plan row.
create or replace function public.expire_lapsed_subscriptions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_free_plan_id uuid;
  v_count integer := 0;
  r record;
begin
  select id into v_free_plan_id
  from public.subscription_plans
  where tier = 'free'
  order by created_at asc
  limit 1;

  for r in
    update public.user_subscriptions us
       set status = 'expired',
           updated_at = now()
      from public.subscription_plans sp
     where sp.id = us.plan_id
       and sp.tier <> 'free'
       and us.status = 'active'
       and us.expires_at is not null
       and us.expires_at <= now()
    returning us.user_id
  loop
    v_count := v_count + 1;
    if v_free_plan_id is not null
       and not exists (
         select 1 from public.user_subscriptions x
         where x.user_id = r.user_id and x.status = 'active'
       ) then
      insert into public.user_subscriptions (user_id, plan_id, status, started_at, expires_at)
      values (r.user_id, v_free_plan_id, 'active', now(), null);
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.expire_lapsed_subscriptions() from public;
grant execute on function public.expire_lapsed_subscriptions() to service_role;

-- 2. One safe way to start or renew a paid plan.
--    Brings back a lapsed paid plan (with its unused credits) instead of starting a blank one.
create or replace function public.activate_subscription(
  p_user_id uuid,
  p_plan_id uuid,
  p_billing_interval text,
  p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row_id uuid;
  v_tier text;
begin
  select tier into v_tier from public.subscription_plans where id = p_plan_id;
  if v_tier is null then
    raise exception 'PLAN_NOT_FOUND';
  end if;

  -- Serialise changes for one client.
  perform pg_advisory_xact_lock(hashtext('activate_subscription:' || p_user_id::text));

  if v_tier <> 'free' then
    -- A lapsed paid plan comes back first, so unused credits return with it.
    select us.id into v_row_id
    from public.user_subscriptions us
    join public.subscription_plans sp on sp.id = us.plan_id
    where us.user_id = p_user_id
      and us.status = 'expired'
      and sp.tier <> 'free'
    order by us.started_at desc
    limit 1;

    if v_row_id is not null then
      -- Retire the temporary Free row so only one plan is active.
      update public.user_subscriptions us
         set status = 'expired', updated_at = now()
        from public.subscription_plans sp
       where sp.id = us.plan_id and sp.tier = 'free'
         and us.user_id = p_user_id and us.status = 'active';

      update public.user_subscriptions
         set plan_id = p_plan_id,
             status = 'active',
             started_at = now(),
             expires_at = p_expires_at,
             billing_interval = coalesce(p_billing_interval, billing_interval),
             updated_at = now()
       where id = v_row_id;
      return v_row_id;
    end if;
  end if;

  -- Otherwise change the current active row in place (for example Free to paid, or an upgrade).
  select id into v_row_id
  from public.user_subscriptions
  where user_id = p_user_id and status = 'active'
  order by started_at desc
  limit 1;

  if v_row_id is not null then
    update public.user_subscriptions
       set plan_id = p_plan_id,
           started_at = now(),
           expires_at = p_expires_at,
           billing_interval = coalesce(p_billing_interval, billing_interval),
           updated_at = now()
     where id = v_row_id;
    return v_row_id;
  end if;

  insert into public.user_subscriptions (user_id, plan_id, status, started_at, expires_at, billing_interval)
  values (p_user_id, p_plan_id, 'active', now(), p_expires_at, coalesce(p_billing_interval, 'monthly'))
  returning id into v_row_id;
  return v_row_id;
end;
$$;

revoke all on function public.activate_subscription(uuid, uuid, text, timestamptz) from public;
grant execute on function public.activate_subscription(uuid, uuid, text, timestamptz) to service_role;

-- 3. AI credits can never be spent on a plan whose end date has passed,
--    even in the short gap before the hourly check marks it expired.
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
    and (us.expires_at is null or us.expires_at > now())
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

-- 4. Run the expiry check every hour (only if the scheduler extension is switched on).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('expire-lapsed-subscriptions')
    where exists (select 1 from cron.job where jobname = 'expire-lapsed-subscriptions');
    perform cron.schedule('expire-lapsed-subscriptions', '5 * * * *', 'select public.expire_lapsed_subscriptions();');
  else
    raise notice 'pg_cron is not enabled: schedule expire_lapsed_subscriptions() hourly another way.';
  end if;
end;
$$;



-- ---- 20261105140000_meta_conversion_reporting.sql ----
-- Meta enquiry reporting (opt-in, per business).
-- A business can choose to tell its own Meta tracking (its "pixel") when a
-- visitor sends an enquiry through Adverteese. Off by default. Only used when
-- the visitor also ticks a consent box. No name, email or message is ever sent.


-- 1. The business's choice -----------------------------------------------------
create table if not exists public.meta_conversion_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  pixel_id text,
  test_event_code text,
  consent_confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Switching on needs a pixel and the business's own confirmation.
  constraint meta_conversion_settings_ready_check
    check (not enabled or (pixel_id is not null and consent_confirmed_at is not null)),
  constraint meta_conversion_settings_pixel_check
    check (pixel_id is null or pixel_id ~ '^[0-9]{8,20}$')
);

alter table public.meta_conversion_settings enable row level security;

drop policy if exists "Owners read their Meta reporting settings" on public.meta_conversion_settings;
create policy "Owners read their Meta reporting settings"
  on public.meta_conversion_settings for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Owners add their Meta reporting settings" on public.meta_conversion_settings;
create policy "Owners add their Meta reporting settings"
  on public.meta_conversion_settings for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Owners change their Meta reporting settings" on public.meta_conversion_settings;
create policy "Owners change their Meta reporting settings"
  on public.meta_conversion_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Admins read Meta reporting settings" on public.meta_conversion_settings;
create policy "Admins read Meta reporting settings"
  on public.meta_conversion_settings for select to authenticated
  using (public.user_is_admin());

-- 2. What happened to each report ---------------------------------------------
-- One row per enquiry, so an enquiry can never be reported twice. Holds no
-- personal details: no name, email, IP address or click ID.
create table if not exists public.meta_conversion_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null unique,
  ad_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped')),
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists meta_conversion_events_user_idx
  on public.meta_conversion_events (user_id, created_at desc);

alter table public.meta_conversion_events enable row level security;

drop policy if exists "Owners read their Meta reports" on public.meta_conversion_events;
create policy "Owners read their Meta reports"
  on public.meta_conversion_events for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Admins read all Meta reports" on public.meta_conversion_events;
create policy "Admins read all Meta reports"
  on public.meta_conversion_events for select to authenticated
  using (public.user_is_admin());

-- 3. Lets the ad page know whether to show the consent box --------------------
-- Answers yes/no only. Reveals nothing about the business.
create or replace function public.meta_reporting_on_for_ad(p_ad_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.enabled and s.pixel_id is not null
    from public.ads a
    join public.meta_conversion_settings s on s.user_id = a.user_id
    where a.id = p_ad_id
    limit 1
  ), false);
$$;

revoke all on function public.meta_reporting_on_for_ad(uuid) from public;
grant execute on function public.meta_reporting_on_for_ad(uuid) to anon, authenticated, service_role;



-- ---- undo everything above ----
rollback;

-- ---- report (read-only) ----
select 'dry run finished: every change applied cleanly and was then undone' as result, '' as detail
union all
select 'paid plans marked active but already past their end date (the hourly check would move these to Free)',
       count(*)::text
from public.user_subscriptions us join public.subscription_plans sp on sp.id = us.plan_id
where sp.tier <> 'free' and us.status = 'active' and us.expires_at is not null and us.expires_at <= now()
union all
select 'paid plans marked active in total', count(*)::text
from public.user_subscriptions us join public.subscription_plans sp on sp.id = us.plan_id
where sp.tier <> 'free' and us.status = 'active';
