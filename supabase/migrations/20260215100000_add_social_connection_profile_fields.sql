alter table public.user_platform_connections
  add column if not exists account_full_name text,
  add column if not exists account_avatar_url text;
