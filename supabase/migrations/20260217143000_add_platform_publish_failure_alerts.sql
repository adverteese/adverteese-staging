create table if not exists public.platform_publish_failure_alerts (
  id uuid primary key default gen_random_uuid(),
  platform text not null,
  error_class text not null,
  window_start timestamptz not null,
  window_end timestamptz not null,
  failure_count integer not null check (failure_count >= 0),
  previous_failure_count integer not null default 0 check (previous_failure_count >= 0),
  threshold integer not null check (threshold > 0),
  spike_factor numeric(6,2) not null default 2,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_platform_publish_failure_alerts_window_unique
  on public.platform_publish_failure_alerts (platform, error_class, window_start, window_end);

create index if not exists idx_platform_publish_failure_alerts_status_created
  on public.platform_publish_failure_alerts (status, created_at desc);

create index if not exists idx_platform_publish_failure_alerts_platform_class_created
  on public.platform_publish_failure_alerts (platform, error_class, created_at desc);

create index if not exists idx_ad_platform_publications_failed_error_class_updated_at
  on public.ad_platform_publications ((metadata->>'error_class'), platform, updated_at desc)
  where status = 'failed';

create or replace function public.set_platform_publish_failure_alerts_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_platform_publish_failure_alerts_updated_at
  on public.platform_publish_failure_alerts;

create trigger trg_platform_publish_failure_alerts_updated_at
before update on public.platform_publish_failure_alerts
for each row
execute function public.set_platform_publish_failure_alerts_updated_at();
