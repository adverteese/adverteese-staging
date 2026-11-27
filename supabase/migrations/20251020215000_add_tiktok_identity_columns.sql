alter table if exists platform_configurations
    add column if not exists identity_type text;

alter table if exists platform_configurations
    add column if not exists identity_id text;
