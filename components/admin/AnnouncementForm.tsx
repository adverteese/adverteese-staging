import React from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

const announcementSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  content: z.string().min(1, 'Content is required'),
  type: z.enum(['info', 'warning', 'success', 'error']),
  is_active: z.boolean().default(true),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  target_audience: z.string().default('all'),
});

type AnnouncementFormData = z.infer<typeof announcementSchema>;

export interface AnnouncementPayload {
  title: string;
  content: string;
  type: AnnouncementFormData['type'];
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  target_audience: string;
}

export interface AnnouncementSubmissionResponse {
  announcement: AnnouncementPayload & { id: string; created_at: string };
}
interface AnnouncementFormProps {
  announcement?: Partial<AnnouncementPayload>;
  onSubmit: (data: AnnouncementPayload) => Promise<AnnouncementSubmissionResponse | void>;
  isLoading?: boolean;
}

const AnnouncementForm: React.FC<AnnouncementFormProps> = ({
  announcement,
  onSubmit,
  isLoading = false,
}) => {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<AnnouncementFormData>({
    resolver: zodResolver(announcementSchema),
    defaultValues: {
      title: announcement?.title || '',
      content: announcement?.content || '',
      type: announcement?.type || 'info',
      is_active: announcement?.is_active ?? true,
      starts_at: announcement?.starts_at
        ? new Date(announcement.starts_at).toISOString().slice(0, 16)
        : '',
      ends_at: announcement?.ends_at
        ? new Date(announcement.ends_at).toISOString().slice(0, 16)
        : '',
      target_audience: announcement?.target_audience || 'all',
    },
  });

  const handleFormSubmit = (data: AnnouncementFormData) => {
    const payload: AnnouncementPayload = {
      ...data,
      starts_at: data.starts_at ? new Date(data.starts_at).toISOString() : null,
      ends_at: data.ends_at ? new Date(data.ends_at).toISOString() : null,
    };
    onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" {...register('title')} placeholder="Announcement title" />
        {errors.title && <p className="text-sm text-destructive">{errors.title.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="content">Content</Label>
        <Textarea
          id="content"
          {...register('content')}
          placeholder="Announcement content"
          rows={4}
        />
        {errors.content && <p className="text-sm text-destructive">{errors.content.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="type">Type</Label>
        <Select
          onValueChange={(value: AnnouncementPayload['type']) => setValue('type', value)}
          defaultValue={announcement?.type || 'info'}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="info">Info</SelectItem>
            <SelectItem value="warning">Warning</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="error">Error</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center space-x-2">
        <Switch
          id="is_active"
          checked={watch('is_active')}
          onCheckedChange={(checked) => setValue('is_active', checked)}
        />
        <Label htmlFor="is_active">Active</Label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="starts_at">Start Date</Label>
          <Input type="datetime-local" id="starts_at" {...register('starts_at')} />
          {errors.starts_at && (
            <p className="text-sm text-destructive">{errors.starts_at.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="ends_at">End Date</Label>
          <Input type="datetime-local" id="ends_at" {...register('ends_at')} />
          {errors.ends_at && <p className="text-sm text-destructive">{errors.ends_at.message}</p>}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="target_audience">Target Audience</Label>
        <Input id="target_audience" {...register('target_audience')} placeholder="e.g. all users" />
      </div>

      <div className="flex gap-2 pt-4">
        <Button type="submit" disabled={isLoading} className="flex-1">
          {announcement ? 'Update Announcement' : 'Create Announcement'}
        </Button>
      </div>
    </form>
  );
};

export default AnnouncementForm;
