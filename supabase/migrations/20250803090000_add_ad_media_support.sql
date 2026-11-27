-- Ensure dedicated buckets for ad media exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('ad-videos', 'ad-videos', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Extend ad_images table to support mixed media metadata
ALTER TABLE public.ad_images
ADD COLUMN IF NOT EXISTS media_type text DEFAULT 'image';

ALTER TABLE public.ad_images
ADD COLUMN IF NOT EXISTS mime_type text;

ALTER TABLE public.ad_images
ADD COLUMN IF NOT EXISTS bucket text DEFAULT 'ad-images';

ALTER TABLE public.ad_images
ADD COLUMN IF NOT EXISTS file_size bigint;

ALTER TABLE public.ad_images
ALTER COLUMN media_type SET NOT NULL;

ALTER TABLE public.ad_images
ALTER COLUMN bucket SET NOT NULL;

ALTER TABLE public.ad_images
ADD CONSTRAINT ad_images_media_type_check
CHECK (media_type IN ('image', 'video'));

ALTER TABLE public.ad_images
ADD CONSTRAINT ad_images_bucket_check
CHECK (bucket IN ('ad-images', 'ad-videos'));

-- Normalize existing rows to default values
UPDATE public.ad_images
SET media_type = COALESCE(media_type, 'image'),
    bucket = COALESCE(bucket, 'ad-images')
WHERE media_type IS DISTINCT FROM 'image' OR bucket IS DISTINCT FROM 'ad-images' OR media_type IS NULL OR bucket IS NULL;

-- Refresh storage policies to cover both buckets
DROP POLICY IF EXISTS "Admins can manage all ad images" ON storage.objects;

CREATE POLICY "Admins can manage all ad media"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id IN ('ad-images', 'ad-videos')
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.role IN ('admin', 'sub_admin')
  )
)
WITH CHECK (
  bucket_id IN ('ad-images', 'ad-videos')
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.role IN ('admin', 'sub_admin')
  )
);

CREATE POLICY "Owners manage their ad media"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id IN ('ad-images', 'ad-videos')
  AND (
    owner = auth.uid()
    OR split_part(name, '/', 1) = auth.uid()::text
  )
)
WITH CHECK (
  bucket_id IN ('ad-images', 'ad-videos')
  AND (
    owner = auth.uid()
    OR split_part(name, '/', 1) = auth.uid()::text
  )
);

CREATE POLICY "Public read for ad media"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id IN ('ad-images', 'ad-videos'));
