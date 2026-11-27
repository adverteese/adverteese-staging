-- Real audience data (age band + gender) reported by each ad platform, kept per
-- platform. Aggregate counts only, no individuals. Private to the ad owner and
-- admins; never exposed publicly. Written by sync-ad-platform-analytics.
begin;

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

commit;
