'use client';

import { useEffect, useState } from 'react';
import { Link } from '@/lib/navigation';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import JobApplicationModal from '@/components/careers/JobApplicationModal';
import type { AppCareersPageJobOpening as JobOpening } from '@/types/pages/careers';


const Careers = () => {
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [loading, setLoading] = useState(true);
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [departments, setDepartments] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobOpening | null>(null);

  useEffect(() => {
    const fetchFilters = async () => {
      const { data } = await supabase
        .from('job_openings')
        .select('department,location')
        .eq('status', 'open');
      if (data) {
        const deptSet = new Set<string>();
        const locSet = new Set<string>();
        data.forEach((job) => {
          if (job.department) deptSet.add(job.department);
          if (job.location) locSet.add(job.location);
        });
        setDepartments(Array.from(deptSet));
        setLocations(Array.from(locSet));
      }
    };
    fetchFilters();
  }, []);

  useEffect(() => {
    const fetchJobs = async () => {
      setLoading(true);
      try {
        let query = supabase
          .from('job_openings')
          .select('id,title,slug,department,location,short_description,status,created_at')
          .eq('status', 'open')
          .order('created_at', { ascending: false });

        if (departmentFilter !== 'all') {
          query = query.eq('department', departmentFilter);
        }
        if (locationFilter !== 'all') {
          query = query.eq('location', locationFilter);
        }

        const { data, error } = await query;
        if (error) throw error;
        setJobs(data || []);
      } catch (error) {
        console.error('Error loading job openings:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchJobs();
  }, [departmentFilter, locationFilter]);

  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="max-w-4xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold mb-8 text-center">Careers</h1>
        <div className="flex flex-col sm:flex-row gap-4 mb-8">
          <Select
            value={departmentFilter === 'all' ? '' : departmentFilter}
            onValueChange={(value) => setDepartmentFilter(value === 'all' ? 'all' : value)}
          >
            <SelectTrigger className="w-full sm:w-[200px]">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              {departments.map((dept) => (
                <SelectItem key={dept} value={dept}>
                  {dept}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={locationFilter === 'all' ? '' : locationFilter}
            onValueChange={(value) => setLocationFilter(value === 'all' ? 'all' : value)}
          >
            <SelectTrigger className="w-full sm:w-[200px]">
              <SelectValue placeholder="All Locations" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Locations</SelectItem>
              {locations.map((loc) => (
                <SelectItem key={loc} value={loc}>
                  {loc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {loading ? (
          <p className="text-center">Loading...</p>
        ) : jobs.length === 0 ? (
          <p className="text-center text-muted-foreground">No open positions at the moment.</p>
        ) : (
          <div className="space-y-6">
            {jobs.map((job) => {
              const slug = job.slug
                ? job.slug
                : job.title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)+/g, '');
              return (
                <Card key={job.id}>
                  <CardHeader>
                    <Link to={`/careers/${slug}`}>
                      <CardTitle>{job.title}</CardTitle>
                    </Link>
                    {job.department && <CardDescription>{job.department}</CardDescription>}
                  </CardHeader>
                  <CardContent>
                    {job.location && (
                      <p className="text-sm text-muted-foreground">{job.location}</p>
                    )}
                    {job.short_description && (
                      <p className="mt-2 text-sm text-muted-foreground">{job.short_description}</p>
                    )}
                    <Button className="mt-4" onClick={() => setSelectedJob(job)}>
                      Apply Now
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
      <Footer />
      {selectedJob && (
        <JobApplicationModal
          open={!!selectedJob}
          onOpenChange={(open) => !open && setSelectedJob(null)}
          jobId={selectedJob.id}
          jobTitle={selectedJob.title}
        />
      )}
    </div>
  );
};

export default Careers;

