-- Enable multi-account social connections per platform
alter table public.user_platform_connections
  add column if not exists is_default boolean not null default false,
  add column if not exists provider_account_id text;

-- Existing connected rows become the default for their platform
update public.user_platform_connections
set is_default = true
where status = 'connected';

-- Drop legacy uniqueness constraint (one row per user+platform)
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'user_platform_connections_user_id_platform_key'
      and conrelid = 'public.user_platform_connections'::regclass
  ) then
    alter table public.user_platform_connections
      drop constraint user_platform_connections_user_id_platform_key;
  end if;
end $$;

-- Ensure at most one default connected account per user/platform
create unique index if not exists idx_user_platform_connections_default_unique
  on public.user_platform_connections (user_id, platform)
  where is_default = true and status = 'connected';

-- Optional dedupe by provider account id when provider returns one
create unique index if not exists idx_user_platform_connections_provider_unique
  on public.user_platform_connections (user_id, platform, provider_account_id)
  where provider_account_id is not null;
