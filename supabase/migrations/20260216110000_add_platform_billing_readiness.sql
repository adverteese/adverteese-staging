alter table public.user_platform_connections
  add column if not exists billing_status text not null default 'unknown'
    check (billing_status in ('verified', 'unverified', 'unknown', 'error')),
  add column if not exists billing_checked_at timestamptz,
  add column if not exists billing_message text,
  add column if not exists billing_evidence jsonb;

create index if not exists idx_user_platform_connections_connected_lookup
  on public.user_platform_connections (user_id, platform, status, is_default)
  where status = 'connected';

create index if not exists idx_user_platform_connections_billing_status_checked
  on public.user_platform_connections (billing_status, billing_checked_at);
