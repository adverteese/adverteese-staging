-- TikTok BC-authenticated identities may require an additional authorized BC
-- mapping value for ad creation payloads.
alter table if exists public.platform_configurations
  add column if not exists identity_authorized_bc_id text;
