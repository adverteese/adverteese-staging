-- Meta enquiry reporting (opt-in, per business).
-- A business can choose to tell its own Meta tracking (its "pixel") when a
-- visitor sends an enquiry through Adverteese. Off by default. Only used when
-- the visitor also ticks a consent box. No name, email or message is ever sent.

begin;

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

commit;
