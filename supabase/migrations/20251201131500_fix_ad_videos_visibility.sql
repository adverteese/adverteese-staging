-- Ensure the ad-videos bucket is publicly readable for embedded playback.
UPDATE storage.buckets
SET public = TRUE
WHERE id = 'ad-videos';

-- Keep the anonymous read policy in sync so public URLs continue to work.
DROP POLICY IF EXISTS "Public read for ad media" ON storage.objects;
CREATE POLICY "Public read for ad media"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id IN ('ad-images', 'ad-videos'));
