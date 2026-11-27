// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import RichTextEditor from './RichTextEditor';
import SEOTools from './SEOTools';
import FeaturedImageUpload from './FeaturedImageUpload';
import { useToast } from '@/hooks/use-toast';
import { useAutoSave } from '@/hooks/useAutoSave';
import logger from '@/lib/logger';
import { Calendar, Clock, Tag, Eye, Save, Send, Search, CheckCircle2, Loader2 } from 'lucide-react';

const blogPostSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  slug: z.string().min(1, 'Slug is required').max(200, 'Slug too long'),
  excerpt: z.string().max(500, 'Excerpt too long').optional(),
  content: z.string().min(1, 'Content is required'),
  category: z.string().optional(),
  is_published: z.boolean(),
  is_featured: z.boolean(),
  featured_image_url: z.string().optional(),
  tags: z.array(z.string()).optional(),
  scheduled_for: z.string().optional().nullable(),
});

type BlogPostFormData = z.infer<typeof blogPostSchema>;

interface BlogPost extends BlogPostFormData {
  id?: string;
}

interface BlogPostFormProps {
  initialData?: Partial<BlogPost>;
  post?: BlogPost;
  onSave?: (data: BlogPostFormData) => Promise<void>;
  onSubmit?: (data: BlogPostFormData) => void;
  isLoading?: boolean;
}

const BlogPostForm: React.FC<BlogPostFormProps> = ({
  initialData,
  post,
  onSave,
  onSubmit,
  isLoading = false,
}) => {
  const formatDatetimeLocalValue = (value?: string | null) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (num: number) => num.toString().padStart(2, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const normalizeScheduledForValue = (value?: string | null) => {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
  };

  const defaultData = useMemo(() => initialData || post, [initialData, post]);

  const form = useForm<BlogPostFormData>({
    resolver: zodResolver(blogPostSchema),
    defaultValues: {
      title: defaultData?.title || '',
      slug: defaultData?.slug || '',
      excerpt: defaultData?.excerpt || '',
      content: defaultData?.content || '',
      category: defaultData?.category || '',
      is_published: defaultData?.is_published || false,
      is_featured: defaultData?.is_featured || false,
      featured_image_url: defaultData?.featured_image_url || '',
      tags: defaultData?.tags || [],
      scheduled_for: formatDatetimeLocalValue(defaultData?.scheduled_for),
    },
  });

  // Reset form when default data changes
  useEffect(() => {
    logger.debug('BlogPostForm resetting form');
    if (defaultData) {
      form.reset({
        title: defaultData.title || '',
        slug: defaultData.slug || '',
        excerpt: defaultData.excerpt || '',
        content: defaultData.content || '',
        category: defaultData.category || '',
        is_published: defaultData.is_published || false,
        is_featured: defaultData.is_featured || false,
        featured_image_url: defaultData.featured_image_url || '',
        tags: defaultData.tags || [],
        scheduled_for: formatDatetimeLocalValue(defaultData.scheduled_for),
      });
      setSelectedTags(defaultData.tags || []);
    }
  }, [defaultData, form]);

  const [availableTags, setAvailableTags] = useState<string[]>([
    'Digital Marketing',
    'AI',
    'Advertising',
    'Tips',
    'Strategy',
    'Analytics',
    'ROI',
    'Social Media',
    'E-commerce',
    'SEO',
  ]);
  const [selectedTags, setSelectedTags] = useState<string[]>(defaultData?.tags || []);
  const [newTag, setNewTag] = useState('');
  const { toast } = useToast();

  // Auto-save functionality
  const currentFormData = form.watch();
  const autoSaveData = {
    ...currentFormData,
    tags: selectedTags,
    scheduled_for: normalizeScheduledForValue(currentFormData.scheduled_for),
  };

  const { isSaving: isAutoSaving, lastSaved } = useAutoSave({
    data: autoSaveData,
    onSave: async (data) => {
      if (onSave && !data.is_published) {
        await onSave({ ...data, is_published: false });
      }
    },
    delay: 2000,
    enabled: !!defaultData?.id, // Only auto-save for existing posts
  });

  const { watch, setValue } = form;
  const title = watch('title');

  // Auto-generate slug from title
  useEffect(() => {
    if (title && !defaultData?.slug) {
      const slug = title
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim();
      setValue('slug', slug);
    }
  }, [title, setValue, defaultData?.slug]);

  const handleAddTag = () => {
    if (!newTag.trim()) return;

    if (!availableTags.includes(newTag.trim())) {
      setAvailableTags((prev) => [...prev, newTag.trim()]);
    }
    setSelectedTags((prev) => [...prev, newTag.trim()]);
    setNewTag('');
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSEOSuggestion = (field: string, value: string) => {
    setValue(field as keyof BlogPostFormData, value);
  };

  const handleSaveDraft = async () => {
    setValue('is_published', false);
    const formData = form.getValues();
    const dataWithTags = {
      ...formData,
      tags: selectedTags,
      scheduled_for: normalizeScheduledForValue(formData.scheduled_for),
    };
    try {
      if (onSave) await onSave(dataWithTags);
      if (onSubmit) onSubmit(dataWithTags);
      toast({
        title: 'Success',
        description: 'Draft saved successfully',
      });
    } catch (error) {
      logger.error('Error saving draft', error);
      toast({
        title: 'Error',
        description: 'Failed to save draft',
        variant: 'destructive',
      });
    }
  };

  const handlePublish = async () => {
    const formIsValid = await form.trigger();
    if (!formIsValid) {
      toast({
        title: 'Validation Error',
        description: 'Please fix the errors before publishing',
        variant: 'destructive',
      });
      return;
    }

    const scheduledForValue = form.getValues('scheduled_for');
    const parsedScheduledDate = scheduledForValue ? new Date(scheduledForValue) : null;
    const scheduledDate =
      parsedScheduledDate && !Number.isNaN(parsedScheduledDate.getTime())
        ? parsedScheduledDate
        : null;
    const shouldSchedule = !!scheduledDate && scheduledDate.getTime() > Date.now();

    setValue('is_published', !shouldSchedule);
    if (!shouldSchedule && scheduledForValue) {
      setValue('scheduled_for', '');
    }

    const formData = form.getValues();
    const normalizedScheduledFor = normalizeScheduledForValue(formData.scheduled_for);
    const dataWithTags = {
      ...formData,
      tags: selectedTags,
      scheduled_for: normalizedScheduledFor,
    };
    try {
      if (onSave) await onSave(dataWithTags);
      if (onSubmit) onSubmit(dataWithTags);
      toast({
        title: 'Success',
        description: shouldSchedule
          ? `Post scheduled for ${scheduledDate?.toLocaleString()}`
          : 'Post published successfully',
      });
    } catch (error) {
      logger.error('Error publishing post', error);
      toast({
        title: 'Error',
        description: 'Failed to publish post',
        variant: 'destructive',
      });
    }
  };

  return (
    <Form {...form}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Eye className="h-5 w-5" />
                Content
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Title</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter blog post title..." {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="slug"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>URL Slug</FormLabel>
                    <FormControl>
                      <Input placeholder="url-slug" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="excerpt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Excerpt (Optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Brief description of the post..."
                        rows={3}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="content"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Content</FormLabel>
                    <FormControl>
                      <RichTextEditor
                        content={field.value}
                        onChange={field.onChange}
                        placeholder="Start writing your blog post..."
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Publish Options */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="h-5 w-5" />
                Publish
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={form.control}
                name="is_published"
                render={({ field }) => (
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormLabel className="!mt-0">Published</FormLabel>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="is_featured"
                render={({ field }) => (
                  <FormItem className="flex items-center space-x-2">
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormLabel className="!mt-0">Featured Post</FormLabel>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="scheduled_for"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="flex items-center gap-2">
                      <Clock className="h-4 w-4" />
                      Schedule (Optional)
                    </FormLabel>
                    <FormControl>
                      <Input type="datetime-local" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Auto-save indicator */}
              {defaultData?.id && (
                <div className="flex items-center justify-center text-sm text-muted-foreground mb-4">
                  {isAutoSaving ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Auto-saving...
                    </div>
                  ) : lastSaved ? (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-3 w-3 text-success" />
                      Saved {new Date(lastSaved).toLocaleTimeString()}
                    </div>
                  ) : null}
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveDraft}
                  disabled={isLoading || isAutoSaving}
                  className="flex-1"
                >
                  <Save className="h-4 w-4 mr-2" />
                  Save Draft
                </Button>
                <Button
                  type="button"
                  onClick={handlePublish}
                  disabled={isLoading || isAutoSaving}
                  className="flex-1"
                >
                  <Send className="h-4 w-4 mr-2" />
                  Publish
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Category */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Category
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input placeholder="Enter category..." {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* Tags */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Tag className="h-5 w-5" />
                Tags
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  placeholder="Add new tag..."
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleAddTag()}
                />
                <Button onClick={handleAddTag} size="sm">
                  Add
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {availableTags.map((tag) => (
                  <Badge
                    key={tag}
                    variant={selectedTags.includes(tag) ? 'default' : 'outline'}
                    className="cursor-pointer"
                    onClick={() => toggleTag(tag)}
                  >
                    {tag}
                  </Badge>
                ))}
              </div>

              {selectedTags.length > 0 && (
                <div>
                  <Label className="text-sm text-muted-foreground">Selected Tags:</Label>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {selectedTags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Featured Image */}
          <Card>
            <CardHeader>
              <CardTitle>Featured Image</CardTitle>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="featured_image_url"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <FeaturedImageUpload value={field.value || ''} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* SEO Tools */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Search className="h-5 w-5" />
                SEO Optimization
              </CardTitle>
            </CardHeader>
            <CardContent>
              <SEOTools
                title={watch('title') || ''}
                content={watch('content') || ''}
                excerpt={watch('excerpt') || ''}
                slug={watch('slug') || ''}
                onSuggestionApply={handleSEOSuggestion}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </Form>
  );
};

export default BlogPostForm;
