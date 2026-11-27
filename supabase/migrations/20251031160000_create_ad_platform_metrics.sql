create table if not exists ad_platform_metrics (
    id uuid primary key default gen_random_uuid(),
    ad_id uuid not null references ads(id) on delete cascade,
    publication_id uuid not null references ad_platform_publications(id) on delete cascade,
    platform publishing_platform not null,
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
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists ad_platform_metrics_publication_fetched_idx
    on ad_platform_metrics (publication_id, fetched_at desc);

create index if not exists ad_platform_metrics_ad_id_idx
    on ad_platform_metrics (ad_id);

create index if not exists ad_platform_metrics_platform_idx
    on ad_platform_metrics (platform);

create or replace view ad_platform_metrics_latest as
select distinct on (publication_id)
    id,
    publication_id,
    ad_id,
    platform,
    impressions,
    clicks,
    spend,
    conversions,
    reach,
    ctr,
    cpc,
    additional_metrics,
    fetched_at,
    created_at
from ad_platform_metrics
order by publication_id, fetched_at desc;

alter view ad_platform_metrics_latest owner to postgres;

alter table ad_platform_metrics enable row level security;

create policy "Allow ad owners to read platform metrics"
    on ad_platform_metrics
    for select
    using (
        exists (
            select 1
            from ads
            where ads.id = ad_platform_metrics.ad_id
              and ads.user_id = auth.uid()
        )
    );

create policy "Allow admins to read all platform metrics"
    on ad_platform_metrics
    for select
    using (
        exists (
            select 1
            from profiles
            where profiles.user_id = auth.uid()
              and profiles.role = 'admin'
        )
    );
