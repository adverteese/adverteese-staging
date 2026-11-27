alter table public.user_platform_connections
  add column if not exists auth_capabilities jsonb,
  add column if not exists accessible_accounts_count integer,
  add column if not exists last_verified_scope_set text[] default '{}'::text[];

create index if not exists idx_user_platform_connections_accessible_accounts_count
  on public.user_platform_connections (platform, accessible_accounts_count);
