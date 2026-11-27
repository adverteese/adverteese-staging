'use client';

import { useEffect, useState } from 'react';
import { useParams } from '@/lib/navigation';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import JobApplicationModal from '@/components/careers/JobApplicationModal';
import { sanitizeHtml } from '@/utils/htmlSanitizer';
import { SecureContent } from '@/components/security/SecureContent';
import type { AppCareersSlugPageJobOpening as JobOpening } from '@/types/pages/careers';


const JobDetail = () => {
  const { slug } = useParams();
  const [job, setJob] = useState<JobOpening | null>(null);
  const [loading, setLoading] = useState(true);
  const [applyOpen, setApplyOpen] = useState(false);

  useEffect(() => {
    const fetchJob = async () => {
      try {
        const { data, error } = await supabase
          .from('job_openings')
          .select('*')
          .eq('slug', slug)
          .single();
        if (error) throw error;
        setJob(data);
      } catch (error) {
        console.error('Error loading job:', error);
      } finally {
        setLoading(false);
      }
    };

    if (slug) fetchJob();
  }, [slug]);

  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="max-w-3xl mx-auto px-4 py-16">
        {loading ? (
          <p>Loading...</p>
        ) : !job ? (
          <p className="text-center text-muted-foreground">Job not found.</p>
        ) : (
          <>
            <h1 className="text-4xl font-bold mb-4">{job.title}</h1>
            {job.department && (
              <p className="text-xl text-muted-foreground mb-4">{job.department}</p>
            )}
            {job.location && <p className="text-sm text-muted-foreground mb-6">{job.location}</p>}
            {job.description ? (
              <SecureContent
                className="prose max-w-none text-muted-foreground"
                content={sanitizeHtml(job.description)}
              />
            ) : (
              <p className="text-muted-foreground">No description provided.</p>
            )}
            <Button className="mt-8" onClick={() => setApplyOpen(true)}>
              Apply Now
            </Button>
            <JobApplicationModal
              jobId={job.id}
              jobTitle={job.title}
              open={applyOpen}
              onOpenChange={setApplyOpen}
            />
          </>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default JobDetail;

