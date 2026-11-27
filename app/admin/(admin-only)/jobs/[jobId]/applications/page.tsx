'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from '@/lib/navigation';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import logger from '@/lib/logger';
import { useToast } from '@/components/ui/use-toast';
import type { AppAdminAdminOnlyJobsJobIdApplicationsPageJobApplication as JobApplication } from '@/types/pages/admin-only';


const JobApplications: React.FC = () => {
  const { jobId } = useParams<{ jobId: string }>();
  const { toast } = useToast();
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchApplications = useCallback(async () => {
    if (!jobId) return;
    try {
      setIsLoading(true);
      const { data, error } = await supabase.functions.invoke<{ applications: JobApplication[] }>(
        'admin-job-applications',
        { body: { action: 'list', jobId, job_id: jobId } },
      );
      if (error) throw error;
      const apps = data?.applications || [];
      const appsWithUrls = await Promise.all(
        apps.map(async (app) => {
          if (app.cv_path) {
            const { data } = await supabase.storage
              .from('job-applications')
              .createSignedUrl(app.cv_path, 60);
            return { ...app, signed_url: data?.signedUrl };
          }
          return app;
        }),
      );
      setApplications(appsWithUrls);
    } catch (error) {
      logger.error('Error loading applications', error);
      toast({
        title: 'Error',
        description: 'Failed to load applications',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [jobId, toast]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const jobTitle = applications[0]?.job_title;

  return (
    <DashboardLayout
      title="Job Applications"
      subtitle={jobTitle ? `Applications for ${jobTitle}` : 'Applications'}
    >
      <Card>
        <CardHeader>
          <CardTitle>Applications</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-16 bg-muted rounded animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job Title</TableHead>
                    <TableHead>Applicant</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Cover Letter</TableHead>
                    <TableHead>CV</TableHead>
                    <TableHead>Cover Letter</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {applications.map((app) => (
                    <TableRow key={app.id}>
                      <TableCell>{app.job_title}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{app.applicant_name}</span>
                          <span className="text-sm text-muted-foreground">
                            {app.applicant_email}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>{new Date(app.created_at).toLocaleDateString()}</TableCell>
                      <TableCell className="max-w-xs">
                        <div className="line-clamp-2 whitespace-pre-wrap">
                          {app.cover_letter || 'N/A'}
                        </div>
                      </TableCell>
                      <TableCell>
                        {app.cover_letter ? (
                          <Dialog>
                            <DialogTrigger asChild>
                              <Button variant="outline" size="sm">
                                View
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-xl">
                              <DialogHeader>
                                <DialogTitle>Cover Letter</DialogTitle>
                              </DialogHeader>
                              <div className="whitespace-pre-wrap">{app.cover_letter}</div>
                            </DialogContent>
                          </Dialog>
                        ) : (
                          'N/A'
                        )}
                      </TableCell>
                      <TableCell>
                        {app.signed_url ? (
                          <a
                            href={app.signed_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
                            View CV
                          </a>
                        ) : (
                          'N/A'
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {app.cover_letter || 'N/A'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {applications.length === 0 && (
                <p className="text-center text-muted-foreground py-4">No applications found.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </DashboardLayout>
  );
};

export default JobApplications;

