// @ts-nocheck
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface JobApplicationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  jobTitle: string;
}

interface ApplicationForm {
  name: string;
  email: string;
  phone: string;
  coverLetter: string;
  cvPath: string;
}

const JobApplicationModal = ({ open, onOpenChange, jobId, jobTitle }: JobApplicationModalProps) => {
  const [formData, setFormData] = useState<ApplicationForm>({
    name: '',
    email: '',
    phone: '',
    coverLetter: '',
    cvPath: '',
  });
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (field: keyof ApplicationForm, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleFile = async (file: File) => {
    const supportedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (!supportedTypes.includes(file.type)) {
      toast.error('Unsupported file type');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size must be less than 5MB');
      return;
    }

    setUploading(true);
    try {
      const fileExt = file.name.split('.').pop() || 'pdf';
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { data, error: uploadError } = await supabase.storage
        .from('job-applications')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });
      if (uploadError) {
        console.error('CV upload error:', uploadError);
        if (uploadError.details) {
          console.error('Details:', uploadError.details);
        }
        if (uploadError.hint) {
          console.error('Hint:', uploadError.hint);
        }
        toast.error(`Failed to upload CV: ${uploadError.message}`);
        return;
      }

      const filePath = data?.path || fileName;
      setFormData((prev) => ({ ...prev, cvPath: filePath }));
      toast.success('CV uploaded successfully!');
    } catch (error: unknown) {
      console.error('CV upload error:', error);
      const message = error instanceof Error ? error.message : 'Unknown error';
      toast.error(`Failed to upload CV: ${message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { error } = await supabase.from('job_applications').insert({
        job_id: jobId,
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        cover_letter: formData.coverLetter,
        cv_path: formData.cvPath,
      });
      if (error) throw error;
      toast.success('Application submitted successfully!');
      setFormData({ name: '', email: '', phone: '', coverLetter: '', cvPath: '' });
      onOpenChange(false);
    } catch (error) {
      console.error('Application submission error:', error);
      toast.error('Failed to submit application');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Apply for {jobTitle}</DialogTitle>
          <DialogDescription>Fill out the form below to apply for this position.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone</Label>
            <Input
              id="phone"
              value={formData.phone}
              onChange={(e) => handleChange('phone', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="coverLetter">Cover Letter</Label>
            <Textarea
              id="coverLetter"
              value={formData.coverLetter}
              onChange={(e) => handleChange('coverLetter', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cv">CV</Label>
            <Input id="cv" type="file" accept=".pdf,.doc,.docx" onChange={handleFileInput} />
            {formData.cvPath && <p className="text-sm text-muted-foreground">CV uploaded</p>}
          </div>
          <Button type="submit" disabled={submitting || uploading}>
            {submitting ? 'Submitting...' : 'Submit Application'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default JobApplicationModal;
