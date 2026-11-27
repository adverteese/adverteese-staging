-- Ensure job-applications bucket exists and allow uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('job-applications', 'job-applications', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Allow anonymous and authenticated users to upload to the job-applications bucket
CREATE POLICY "Allow public upload to job-applications"
ON storage.objects
FOR INSERT
TO anon, authenticated
WITH CHECK (bucket_id = 'job-applications');

-- Allow anonymous and authenticated users to read from the job-applications bucket
CREATE POLICY "Allow public read for job-applications"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'job-applications');
