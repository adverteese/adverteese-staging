-- Improve ads dashboard load time by supporting the owner filter and created_at
-- ordering used in ManageAds. Also index ad_images lookups for the nested select.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'ads_user_id_created_at_idx'
      AND n.nspname = 'public'
  ) THEN
    CREATE INDEX ads_user_id_created_at_idx ON public.ads (user_id, created_at DESC);
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'ad_images_ad_id_idx'
      AND n.nspname = 'public'
  ) THEN
    CREATE INDEX ad_images_ad_id_idx ON public.ad_images (ad_id);
  END IF;
END$$;

-- Speed up publication metadata updates scoped by ad and platform.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = 'ad_platform_publications_ad_platform_idx'
      AND n.nspname = 'public'
  ) THEN
    CREATE INDEX ad_platform_publications_ad_platform_idx
      ON public.ad_platform_publications (ad_id, platform);
  END IF;
END$$;

-- Help the net._http_response cleanup job prune old rows efficiently.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = '_http_response_created_idx'
      AND n.nspname = 'net'
  ) THEN
    CREATE INDEX _http_response_created_idx ON net._http_response (created);
  END IF;
END$$;
