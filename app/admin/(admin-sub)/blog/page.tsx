'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from '@/lib/navigation';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/components/ui/use-toast';
import logger from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { parseFunctionError } from '@/hooks/useAuth';
import { sanitizeLog } from '@/utils/sanitizeLog';
import BlogPostForm from '@/components/blog/BlogPostForm';
import { format } from 'date-fns';
import {
  Plus,
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  Eye,
  Star,
  FileText,
  TrendingUp,
  Copy,
} from 'lucide-react';
import type { AppAdminAdminSubBlogPageEdgeError as EdgeError, AppAdminAdminSubBlogPageBlogPost as BlogPost, AppAdminAdminSubBlogPageBlogStats as BlogStats, AppAdminAdminSubBlogPageRawBlogPost as RawBlogPost, AppAdminAdminSubBlogPageBlogPostPayload as BlogPostPayload, AppAdminAdminSubBlogPagePostStatus as PostStatus } from '@/types/pages/admin-sub';


const EDGE_FUNCTION_REQUEST_ERROR = 'Failed to send a request to the Edge Function';

const BlogManagement: React.FC = () => {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [stats, setStats] = useState<BlogStats>({
    totalPosts: 0,
    publishedPosts: 0,
    draftPosts: 0,
    totalViews: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [isFormLoading, setIsFormLoading] = useState(false);
  const [isLoadingFullPost, setIsLoadingFullPost] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState<Set<string>>(new Set());
  const { toast } = useToast();

  const loadBlogPosts = useCallback(async () => {
    const requestOptions = {
      body: {
        action: 'list_initial',
      },
    };
    try {
      setIsLoading(true);

      const { data, error } = await supabase.functions.invoke<{
        posts: RawBlogPost[];
      }>('admin-blog', requestOptions);

      if (error) {
        if (error.message === EDGE_FUNCTION_REQUEST_ERROR) {
          const friendly = 'Unable to reach blog service—check network or server configuration.';
          logger.error('Blog posts edge function request failed', error, {
            request: sanitizeLog(requestOptions),
            responseStatus: (error as EdgeError)?.context?.response?.status,
          });
          toast({
            title: 'Error',
            description: friendly,
            variant: 'destructive',
          });
        } else {
          const message = await parseFunctionError(error, 'Failed to load blog posts');
          logger.error('Error loading blog posts', error, {
            request: sanitizeLog(requestOptions),
            responseStatus: (error as EdgeError)?.context?.response?.status,
          });
          toast({
            title: 'Error',
            description: message,
            variant: 'destructive',
          });
        }
        return;
      }

      let posts: RawBlogPost[] = data?.posts || [];

      // Apply frontend filtering
      if (searchTerm) {
        posts = posts.filter(
          (post: RawBlogPost) =>
            post.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            post.slug.toLowerCase().includes(searchTerm.toLowerCase()),
        );
      }

      if (statusFilter === 'published') {
        posts = posts.filter((post: RawBlogPost) => post.is_published);
      } else if (statusFilter === 'draft') {
        posts = posts.filter((post: RawBlogPost) => !post.is_published);
      }
      // Don't filter if statusFilter is 'all'

      const transformedPosts: BlogPost[] = posts.map((post: RawBlogPost) => ({
        id: post.id,
        title: post.title,
        slug: post.slug,
        is_published: post.is_published,
        is_featured: post.is_featured,
        views_count: post.views_count,
        published_at: post.published_at,
        created_at: post.created_at,
        category: post.category || 'General',
        scheduled_for: post.scheduled_for,
        author: {
          first_name: post.profiles?.first_name || 'Unknown',
          last_name: post.profiles?.last_name || 'User',
        },
      }));

      setPosts(transformedPosts);
    } catch (error) {
      const message = await parseFunctionError(error, 'Failed to load blog posts');
      logger.error('Error loading blog posts', error, {
        request: sanitizeLog(requestOptions),
        responseStatus: (error as EdgeError)?.context?.response?.status,
      });
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, statusFilter, toast]);

  useEffect(() => {
    loadBlogPosts();
    loadStats();
  }, [searchTerm, statusFilter, loadBlogPosts]);

  const loadStats = async () => {
    try {
      const { data, error } = await supabase.from('blog_posts').select('is_published, views_count');

      if (error) throw error;

      const totalPosts = data?.length || 0;
      const publishedPosts = data?.filter((p) => p.is_published).length || 0;
      const draftPosts = data?.filter((p) => !p.is_published).length || 0;
      const totalViews = data?.reduce((sum, p) => sum + (p.views_count || 0), 0) || 0;

      setStats({
        totalPosts,
        publishedPosts,
        draftPosts,
        totalViews,
      });
    } catch (error) {
      logger.error('Error loading stats', error);
    }
  };

  const handleCreatePost = async (data: BlogPostPayload) => {
    try {
      setIsFormLoading(true);

      const { error } = await supabase.functions.invoke('admin-blog', {
        body: {
          action: 'create',
          postData: data,
        },
      });

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Blog post created successfully',
      });

      setIsCreateModalOpen(false);
      loadBlogPosts();
      loadStats();
    } catch (error) {
      logger.error('Error creating blog post', error);
      toast({
        title: 'Error',
        description: 'Failed to create blog post',
        variant: 'destructive',
      });
    } finally {
      setIsFormLoading(false);
    }
  };

  const handleUpdatePost = async (data: BlogPostPayload) => {
    if (!editingPost) return;

    try {
      setIsFormLoading(true);

      const { error } = await supabase.functions.invoke('admin-blog', {
        body: {
          action: 'update',
          postId: editingPost.id,
          postData: data,
        },
      });

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Blog post updated successfully',
      });

      loadBlogPosts();
      loadStats();
    } catch (error) {
      logger.error('Error updating blog post', error);
      toast({
        title: 'Error',
        description: 'Failed to update blog post',
        variant: 'destructive',
      });
    } finally {
      setIsFormLoading(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!confirm('Are you sure you want to delete this blog post?')) return;

    try {
      const { error } = await supabase.functions.invoke('admin-blog', {
        body: {
          action: 'delete',
          postId,
        },
      });

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Blog post deleted successfully',
      });

      loadBlogPosts();
      loadStats();
    } catch (error) {
      logger.error('Error deleting blog post', error);
      toast({
        title: 'Error',
        description: 'Failed to delete blog post',
        variant: 'destructive',
      });
    }
  };

  const handleDuplicatePost = async (post: BlogPost) => {
    try {
      const duplicatedPost = {
        ...post,
        title: `${post.title} (Copy)`,
        slug: `${post.slug}-copy-${Date.now()}`,
        is_published: false,
        scheduled_for: post.scheduled_for ?? undefined,
      };

      await handleCreatePost(duplicatedPost);
      toast({
        title: 'Success',
        description: 'Blog post duplicated successfully',
      });
    } catch (error) {
      logger.error('Error duplicating post', error);
      toast({
        title: 'Error',
        description: 'Failed to duplicate blog post',
        variant: 'destructive',
      });
    }
  };

  const loadFullBlogPost = async (postId: string) => {
    try {
      setIsLoadingFullPost(true);
      logger.debug('Loading full post', { postId });

      const { data, error } = await supabase.functions.invoke('admin-blog', {
        body: {
          action: 'get_full_post',
          postId,
        },
      });

      if (error) {
        logger.error('Error from admin-blog function', error);
        throw error;
      }

      logger.debug('Full post data retrieved');

      const fullPost = {
        id: data.post.id,
        title: data.post.title,
        slug: data.post.slug,
        content: data.post.content,
        excerpt: data.post.excerpt,
        featured_image_url: data.post.featured_image_url,
        tags: data.post.tags || [],
        is_published: data.post.is_published,
        is_featured: data.post.is_featured,
        views_count: data.post.views_count,
        published_at: data.post.published_at,
        created_at: data.post.created_at,
        category: data.post.category || 'General',
        scheduled_for: data.post.scheduled_for,
        author: {
          first_name: data.post.profiles?.first_name || 'Unknown',
          last_name: data.post.profiles?.last_name || 'User',
        },
      };

      logger.debug('Setting editing post');
      setEditingPost(fullPost);
    } catch (error) {
      logger.error('Error loading full blog post', error);
      toast({
        title: 'Error',
        description: 'Failed to load blog post details',
        variant: 'destructive',
      });
    } finally {
      setIsLoadingFullPost(false);
    }
  };

  const handleEditPost = (post: BlogPost) => {
    loadFullBlogPost(post.id);
  };

  const handleViewPost = (slug: string) => {
    navigate(`/blog/${slug}`);
  };

  const handleBulkDelete = async () => {
    if (selectedPosts.size === 0) return;

    if (!confirm(`Are you sure you want to delete ${selectedPosts.size} selected posts?`)) return;

    try {
      const deletePromises = Array.from(selectedPosts).map((postId) =>
        supabase.functions.invoke('admin-blog', {
          body: {
            action: 'delete',
            postId,
          },
        }),
      );

      await Promise.all(deletePromises);

      toast({
        title: 'Success',
        description: `${selectedPosts.size} posts deleted successfully`,
      });

      setSelectedPosts(new Set());
      loadBlogPosts();
      loadStats();
    } catch (error) {
      logger.error('Error deleting posts', error);
      toast({
        title: 'Error',
        description: 'Failed to delete selected posts',
        variant: 'destructive',
      });
    }
  };

  const togglePostSelection = (postId: string) => {
    const newSelection = new Set(selectedPosts);
    if (newSelection.has(postId)) {
      newSelection.delete(postId);
    } else {
      newSelection.add(postId);
    }
    setSelectedPosts(newSelection);
  };

  const toggleSelectAll = () => {
    if (selectedPosts.size === posts.length) {
      setSelectedPosts(new Set());
    } else {
      setSelectedPosts(new Set(posts.map((p) => p.id)));
    }
  };

  const getPostStatus = (post: Pick<BlogPost, 'is_published' | 'scheduled_for'>): PostStatus => {
    if (post.is_published) return 'published';
    if (post.scheduled_for) {
      const scheduledDate = new Date(post.scheduled_for);
      if (!Number.isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now()) {
        return 'scheduled';
      }
    }
    return 'draft';
  };

  const getStatusColor = (status: PostStatus) => {
    switch (status) {
      case 'published':
        return 'bg-success';
      case 'scheduled':
        return 'bg-info';
      default:
        return 'bg-warning';
    }
  };

  const renderStatusBadge = (post: BlogPost) => {
    const status = getPostStatus(post);
    const label =
      status === 'published' ? 'Published' : status === 'scheduled' ? 'Scheduled' : 'Draft';
    return (
      <Badge variant="secondary" className={`${getStatusColor(status)} text-white`}>
        {label}
      </Badge>
    );
  };

  return (
    <DashboardLayout
      title="Blog Management"
      subtitle="Manage blog posts and content"
      actions={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {selectedPosts.size > 0 && (
            <Button
              variant="destructive"
              onClick={handleBulkDelete}
              size="sm"
              className="w-full sm:w-auto"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete Selected ({selectedPosts.size})
            </Button>
          )}
          <Button onClick={() => setIsCreateModalOpen(true)} className="w-full sm:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Create Post
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Posts</p>
                  <p className="text-2xl font-bold">{stats.totalPosts}</p>
                </div>
                <FileText className="h-8 w-8 text-info" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Published</p>
                  <p className="text-2xl font-bold">{stats.publishedPosts}</p>
                </div>
                <Eye className="h-8 w-8 text-success" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Drafts</p>
                  <p className="text-2xl font-bold">{stats.draftPosts}</p>
                </div>
                <Edit className="h-8 w-8 text-warning" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Views</p>
                  <p className="text-2xl font-bold">{stats.totalViews.toLocaleString()}</p>
                </div>
                <TrendingUp className="h-8 w-8 text-accent" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <div className="relative w-full md:flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search posts..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                value={statusFilter || 'all'}
                onValueChange={(value) => setStatusFilter(value === 'all' ? '' : value)}
              >
                <SelectTrigger className="w-full md:w-48">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Posts Table */}
        <Card>
          <CardHeader>
            <CardTitle>Blog Posts</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-16 rounded bg-muted animate-pulse" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-muted-foreground">
                <FileText className="h-10 w-10" />
                <p className="text-sm">
                  No blog posts found. Try adjusting your filters or create a new post.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-4 md:hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {selectedPosts.size > 0
                        ? `${selectedPosts.size} selected`
                        : `${posts.length} posts`}
                    </span>
                    <Button variant="outline" size="sm" onClick={toggleSelectAll}>
                      {selectedPosts.size === posts.length ? 'Clear selection' : 'Select all'}
                    </Button>
                  </div>
                  {posts.map((post) => (
                    <div
                      key={post.id}
                      className="space-y-3 rounded-lg border border-border bg-muted/40 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-1 items-start gap-3">
                          <Checkbox
                            checked={selectedPosts.has(post.id)}
                            onCheckedChange={() => togglePostSelection(post.id)}
                          />
                          <div className="flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold leading-snug">{post.title}</h3>
                              {post.is_featured && <Star className="h-4 w-4 text-warning" />}
                            </div>
                            <p className="text-sm text-muted-foreground">/{post.slug}</p>
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleEditPost(post)}>
                              <Edit className="mr-2 h-4 w-4" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleViewPost(post.slug)}>
                              <Eye className="mr-2 h-4 w-4" />
                              View
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleDuplicatePost(post)}>
                              <Copy className="mr-2 h-4 w-4" />
                              Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDeletePost(post.id)}
                              className="text-destructive"
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <Badge variant="outline">{post.category}</Badge>
                        <span className="text-muted-foreground">
                          {post.author.first_name} {post.author.last_name}
                        </span>
                        {renderStatusBadge(post)}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                        <span>{post.views_count} views</span>
                        <span>
                          {post.published_at
                            ? format(new Date(post.published_at), 'MMM d, yyyy')
                            : format(new Date(post.created_at), 'MMM d, yyyy')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <Table className="min-w-[800px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">
                          <Checkbox
                            checked={selectedPosts.size === posts.length && posts.length > 0}
                            onCheckedChange={toggleSelectAll}
                          />
                        </TableHead>
                        <TableHead>Title</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Author</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Views</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {posts.map((post) => (
                        <TableRow key={post.id}>
                          <TableCell>
                            <Checkbox
                              checked={selectedPosts.has(post.id)}
                              onCheckedChange={() => togglePostSelection(post.id)}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div>
                                <div className="font-medium">{post.title}</div>
                                <div className="text-sm text-muted-foreground">/{post.slug}</div>
                              </div>
                              {post.is_featured && <Star className="h-4 w-4 text-warning" />}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{post.category}</Badge>
                          </TableCell>
                          <TableCell>
                            {post.author.first_name} {post.author.last_name}
                          </TableCell>
                          <TableCell>
                            {renderStatusBadge(post)}
                          </TableCell>
                          <TableCell>{post.views_count}</TableCell>
                          <TableCell>
                            {post.published_at
                              ? format(new Date(post.published_at), 'MMM d, yyyy')
                              : format(new Date(post.created_at), 'MMM d, yyyy')}
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleEditPost(post)}>
                                  <Edit className="h-4 w-4 mr-2" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleViewPost(post.slug)}>
                                  <Eye className="h-4 w-4 mr-2" />
                                  View
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDuplicatePost(post)}>
                                  <Copy className="h-4 w-4 mr-2" />
                                  Duplicate
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleDeletePost(post.id)}
                                  className="text-destructive"
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Create Post Modal */}
        <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
          <DialogContent className="max-w-7xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create New Blog Post</DialogTitle>
              <DialogDescription>
                Fill out the form below to publish a new blog article.
              </DialogDescription>
            </DialogHeader>
            <BlogPostForm onSave={handleCreatePost} isLoading={isFormLoading} />
          </DialogContent>
        </Dialog>

        {/* Edit Post Modal */}
        <Dialog open={!!editingPost || isLoadingFullPost} onOpenChange={() => setEditingPost(null)}>
          <DialogContent className="max-w-7xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Blog Post</DialogTitle>
              <DialogDescription>
                Update the content or settings of the existing post.
              </DialogDescription>
            </DialogHeader>
            {isLoadingFullPost ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                <span className="ml-2">Loading blog post...</span>
              </div>
            ) : editingPost ? (
              <BlogPostForm
                initialData={editingPost}
                onSave={handleUpdatePost}
                isLoading={isFormLoading}
              />
            ) : null}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default BlogManagement;

