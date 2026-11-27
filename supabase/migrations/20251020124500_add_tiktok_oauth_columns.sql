-- Add TikTok OAuth token storage fields to platform configurations
alter table if exists platform_configurations
    add column if not exists refresh_token text;

alter table if exists platform_configurations
    add column if not exists token_expires_at timestamptz;

alter table if exists platform_configurations
    add column if not exists token_last_refreshed_at timestamptz;
