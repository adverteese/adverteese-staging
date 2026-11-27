create table if not exists public.ad_platform_metrics_current (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null unique references public.ad_platform_publications(id) on delete cascade,
  ad_id uuid not null references public.ads(id) on delete cascade,
  platform public.publishing_platform not null,
  impressions bigint,
  clicks bigint,
  spend numeric,
  revenue numeric,
  conversions bigint,
  reach bigint,
  ctr numeric,
  cpc numeric,
  additional_metrics jsonb,
  fetched_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ad_platform_metrics_current_ad_id
  on public.ad_platform_metrics_current (ad_id);

create index if not exists idx_ad_platform_metrics_current_platform
  on public.ad_platform_metrics_current (platform);

alter table public.ad_platform_metrics_current enable row level security;
grant select on public.ad_platform_metrics_current to authenticated;

drop policy if exists "Allow ad owners to read current platform metrics" on public.ad_platform_metrics_current;
create policy "Allow ad owners to read current platform metrics"
  on public.ad_platform_metrics_current
  for select
  using (
    exists (
      select 1
      from public.ads
      where ads.id = ad_platform_metrics_current.ad_id
        and ads.user_id = auth.uid()
    )
  );

drop policy if exists "Allow admins to read all current platform metrics" on public.ad_platform_metrics_current;
create policy "Allow admins to read all current platform metrics"
  on public.ad_platform_metrics_current
  for select
  using (
    exists (
      select 1
      from public.profiles
      where profiles.user_id = auth.uid()
        and profiles.role = 'admin'
    )
  );

create table if not exists public.ad_platform_geo_metrics_current (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.ad_platform_publications(id) on delete cascade,
  ad_id uuid not null references public.ads(id) on delete cascade,
  platform public.publishing_platform not null,
  location_type text not null check (location_type in ('country', 'region', 'city')),
  location_label text not null,
  impressions numeric not null default 0,
  clicks numeric not null default 0,
  spend numeric not null default 0,
  reach numeric not null default 0,
  ctr numeric not null default 0,
  locations text[] not null default '{}',
  is_estimated boolean not null default false,
  metadata jsonb,
  fetched_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (publication_id, location_type, location_label)
);

create index if not exists idx_ad_platform_geo_metrics_current_ad_id
  on public.ad_platform_geo_metrics_current (ad_id);

create index if not exists idx_ad_platform_geo_metrics_current_platform
  on public.ad_platform_geo_metrics_current (platform);

create index if not exists idx_ad_platform_geo_metrics_current_location
  on public.ad_platform_geo_metrics_current (location_type, location_label);

alter table public.ad_platform_geo_metrics_current enable row level security;
grant select on public.ad_platform_geo_metrics_current to authenticated;

drop policy if exists "Allow ad owners to read current geo platform metrics" on public.ad_platform_geo_metrics_current;
create policy "Allow ad owners to read current geo platform metrics"
  on public.ad_platform_geo_metrics_current
  for select
  using (
    exists (
      select 1
      from public.ads
      where ads.id = ad_platform_geo_metrics_current.ad_id
        and ads.user_id = auth.uid()
    )
  );

drop policy if exists "Allow admins to read all current geo platform metrics" on public.ad_platform_geo_metrics_current;
create policy "Allow admins to read all current geo platform metrics"
  on public.ad_platform_geo_metrics_current
  for select
  using (
    exists (
      select 1
      from public.profiles
      where profiles.user_id = auth.uid()
        and profiles.role = 'admin'
    )
  );

create or replace function public.set_ad_platform_current_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_ad_platform_metrics_current_updated_at on public.ad_platform_metrics_current;
create trigger trg_ad_platform_metrics_current_updated_at
before update on public.ad_platform_metrics_current
for each row
execute function public.set_ad_platform_current_updated_at();

drop trigger if exists trg_ad_platform_geo_metrics_current_updated_at on public.ad_platform_geo_metrics_current;
create trigger trg_ad_platform_geo_metrics_current_updated_at
before update on public.ad_platform_geo_metrics_current
for each row
execute function public.set_ad_platform_current_updated_at();
