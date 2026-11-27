drop view if exists ad_platform_metrics_latest;

create view ad_platform_metrics_latest as
select distinct on (publication_id)
    id,
    publication_id,
    ad_id,
    platform,
    impressions,
    clicks,
    spend,
    revenue,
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
