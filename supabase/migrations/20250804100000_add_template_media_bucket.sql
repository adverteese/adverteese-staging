-- Ensure private bucket for template-driven media previews exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('template-media', 'template-media', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Refresh admin and owner policies to include the new bucket
DROP POLICY IF EXISTS "Admins can manage all ad media" ON storage.objects;
CREATE POLICY "Admins can manage all ad media"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id IN ('ad-images', 'ad-videos', 'template-media')
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.role IN ('admin', 'sub_admin')
  )
)
WITH CHECK (
  bucket_id IN ('ad-images', 'ad-videos', 'template-media')
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.role IN ('admin', 'sub_admin')
  )
);

DROP POLICY IF EXISTS "Owners manage their ad media" ON storage.objects;
CREATE POLICY "Owners manage their ad media"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id IN ('ad-images', 'ad-videos', 'template-media')
  AND (
    owner = auth.uid()
    OR split_part(name, '/', 1) = auth.uid()::text
  )
)
WITH CHECK (
  bucket_id IN ('ad-images', 'ad-videos', 'template-media')
  AND (
    owner = auth.uid()
    OR split_part(name, '/', 1) = auth.uid()::text
  )
);

DROP POLICY IF EXISTS "Public read for ad media" ON storage.objects;
CREATE POLICY "Public read for ad media"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id IN ('ad-images', 'ad-videos'));

DROP POLICY IF EXISTS "Authenticated read for template media" ON storage.objects;
CREATE POLICY "Authenticated read for template media"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'template-media');
