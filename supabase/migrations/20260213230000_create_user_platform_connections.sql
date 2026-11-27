-- Per-user social platform connections for publish/AI gating
create table if not exists public.user_platform_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform public.publishing_platform not null,
  status text not null default 'connected' check (status in ('connected', 'expired', 'error', 'revoked')),
  account_id text,
  account_name text,
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  scopes text[] default '{}'::text[],
  last_validated_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, platform)
);

create index if not exists idx_user_platform_connections_user_status
  on public.user_platform_connections (user_id, status);

alter table public.user_platform_connections enable row level security;

drop policy if exists "Users can read own platform connections" on public.user_platform_connections;
create policy "Users can read own platform connections"
  on public.user_platform_connections
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own platform connections" on public.user_platform_connections;
create policy "Users can insert own platform connections"
  on public.user_platform_connections
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own platform connections" on public.user_platform_connections;
create policy "Users can update own platform connections"
  on public.user_platform_connections
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own platform connections" on public.user_platform_connections;
create policy "Users can delete own platform connections"
  on public.user_platform_connections
  for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.set_user_platform_connections_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_platform_connections_updated_at on public.user_platform_connections;
create trigger trg_user_platform_connections_updated_at
before update on public.user_platform_connections
for each row
execute function public.set_user_platform_connections_updated_at();
