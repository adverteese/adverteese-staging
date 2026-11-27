-- Reintroduce policy allowing admins to manage all ad images
CREATE POLICY "Admins can manage all ad images"
ON storage.objects
FOR ALL
USING (
  bucket_id = 'ad-images' AND EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
    AND profiles.role IN ('admin', 'sub_admin')
  )
);

