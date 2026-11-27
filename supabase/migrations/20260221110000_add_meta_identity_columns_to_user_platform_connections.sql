-- Explicit Meta identity columns for Facebook/Instagram onboarding and publishing.
-- Backward compatibility is handled in functions by falling back to provider_account_id.
alter table public.user_platform_connections
  add column if not exists page_id text,
  add column if not exists instagram_actor_id text;

create index if not exists idx_user_platform_connections_page_id
  on public.user_platform_connections (user_id, platform, page_id)
  where page_id is not null;

create index if not exists idx_user_platform_connections_instagram_actor_id
  on public.user_platform_connections (user_id, platform, instagram_actor_id)
  where instagram_actor_id is not null;
