-- TikTok ad delivery identity must be a linked TikTok account identity ID,
-- not the advertiser ID. Clear invalid legacy rows so admins can re-save with
-- the correct linked identity.
update public.platform_configurations
set
  identity_type = null,
  identity_id = null,
  updated_at = now()
where
  platform = 'tiktok_ads'
  and nullif(btrim(coalesce(identity_id, '')), '') is not null
  and btrim(coalesce(identity_id, '')) = btrim(coalesce(api_key, ''));
