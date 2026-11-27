-- Enable RLS and add policies for job applications
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;

-- Allow anonymous and authenticated users to insert job applications
CREATE POLICY "Allow public insert on job_applications"
ON public.job_applications
FOR INSERT
TO anon, authenticated
WITH CHECK (
  job_id IS NOT NULL
  AND name IS NOT NULL
  AND email IS NOT NULL
  AND email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$'
);

-- Allow anonymous and authenticated users to select job applications (optional)
CREATE POLICY "Allow public select on job_applications"
ON public.job_applications
FOR SELECT
TO anon, authenticated
USING (true);
