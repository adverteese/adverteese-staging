'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import logger from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { Plus, Edit, X, Search, FileText } from 'lucide-react';
import { useNavigate } from '@/lib/navigation';
import type { AppAdminAdminOnlyJobsPageJob as Job, AppAdminAdminOnlyJobsPageJobPayload as JobPayload } from '@/types/pages/admin-only';


const JobManagement: React.FC = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [formData, setFormData] = useState<JobPayload>({
    title: '',
    description: '',
    location: '',
    employment_type: 'full-time',
    status: 'open',
  });

  const fetchJobs = useCallback(async () => {
    try {
      setIsLoading(true);
      const { data, error } = await supabase.functions.invoke<{ jobs: Job[] }>('admin-jobs', {
        body: { action: 'list' },
      });
      if (error) throw error;
      let jobList: Job[] = data?.jobs || [];

      if (searchTerm) {
        jobList = jobList.filter((job) =>
          job.title.toLowerCase().includes(searchTerm.toLowerCase()),
        );
      }

      if (statusFilter === 'open' || statusFilter === 'closed') {
        jobList = jobList.filter((job) => job.status === statusFilter);
      }

      setJobs(jobList);
    } catch (error) {
      logger.error('Error loading jobs', error);
      toast({
        title: 'Error',
        description: 'Failed to load jobs',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, statusFilter, toast]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const openCreateDialog = () => {
    setEditingJob(null);
    setFormData({
      title: '',
      description: '',
      location: '',
      employment_type: 'full-time',
      status: 'open',
    });
    setIsDialogOpen(true);
  };

  const openEditDialog = (job: Job) => {
    setEditingJob(job);
    setFormData({
      title: job.title,
      description: job.description || '',
      location: job.location || '',
      employment_type: job.employment_type,
      status: job.status,
    });
    setIsDialogOpen(true);
  };

  const handleSaveJob = async () => {
    try {
      const body = editingJob
        ? { action: 'update', id: editingJob.id, updates: formData }
        : { action: 'create', jobData: formData };
      const { error } = await supabase.functions.invoke('admin-jobs', {
        body,
      });
      if (error) throw error;
      toast({
        title: 'Success',
        description: `Job ${editingJob ? 'updated' : 'created'} successfully`,
      });
      setIsDialogOpen(false);
      setEditingJob(null);
      fetchJobs();
    } catch (error) {
      logger.error('Error saving job', error);
      toast({
        title: 'Error',
        description: 'Failed to save job',
        variant: 'destructive',
      });
    }
  };

  const handleCloseJob = async (jobId: string) => {
    try {
      const { error } = await supabase.functions.invoke('admin-jobs', {
        body: { action: 'close', id: jobId },
      });
      if (error) throw error;
      toast({ title: 'Success', description: 'Job closed' });
      fetchJobs();
    } catch (error) {
      logger.error('Error closing job', error);
      toast({
        title: 'Error',
        description: 'Failed to close job',
        variant: 'destructive',
      });
    }
  };

  return (
    <DashboardLayout
      title="Job Management"
      subtitle="Manage job listings"
      actions={
        <Button onClick={openCreateDialog}>
          <Plus className="mr-2 h-4 w-4" /> Add Job
        </Button>
      }
    >
      <div className="space-y-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search jobs..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value)}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Jobs</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-16 bg-muted rounded animate-pulse" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Employment Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-[140px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {jobs.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="font-medium">{job.title}</TableCell>
                      <TableCell>{job.location}</TableCell>
                      <TableCell className="capitalize">{job.employment_type}</TableCell>
                      <TableCell>
                        <Badge variant={job.status === 'open' ? 'default' : 'secondary'}>
                          {job.status === 'open' ? 'Open' : 'Closed'}
                        </Badge>
                      </TableCell>
                      <TableCell className="flex gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => navigate(`/admin/jobs/${job.id}/applications`)}
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEditDialog(job)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        {job.status === 'open' && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleCloseJob(job.id)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>{editingJob ? 'Edit Job' : 'Create Job'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              placeholder="Job Title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            />
            <Textarea
              placeholder="Description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
            <Input
              placeholder="Location"
              value={formData.location}
              onChange={(e) => setFormData({ ...formData, location: e.target.value })}
            />
            <Select
              value={formData.employment_type}
              onValueChange={(value) => setFormData({ ...formData, employment_type: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Job Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="full-time">Full-time</SelectItem>
                <SelectItem value="part-time">Part-time</SelectItem>
                <SelectItem value="contract">Contract</SelectItem>
                <SelectItem value="internship">Internship</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center space-x-2">
              <Switch
                id="status"
                checked={formData.status === 'open'}
                onCheckedChange={(checked) =>
                  setFormData({ ...formData, status: checked ? 'open' : 'closed' })
                }
              />
              <label htmlFor="status" className="text-sm font-medium">
                Open
              </label>
            </div>
            <Button onClick={handleSaveJob} className="w-full">
              {editingJob ? 'Update Job' : 'Create Job'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default JobManagement;

