do $$
begin
  if not exists (
    select 1 from pg_type where typname = 'campaign_objective'
  ) then
    create type public.campaign_objective as enum ('awareness', 'traffic', 'conversions', 'leads');
  end if;
end$$;

alter table public.ads
  add column if not exists objective public.campaign_objective not null default 'awareness';

alter table public.ad_platform_publications
  add column if not exists objective public.campaign_objective;
