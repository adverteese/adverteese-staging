'use client';

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import CategoryForm from '@/components/blog/CategoryForm';
import AnnouncementForm, {
  type AnnouncementPayload,
  type AnnouncementSubmissionResponse,
} from '@/components/admin/AnnouncementForm';
import { Plus, Edit, Trash2, Tag, Globe, MessageSquare, Link as LinkIcon } from 'lucide-react';
import type { Category } from '@/types/category';
import { generateCategorySlug } from '@/utils/categoryHelpers';
import type { AppAdminAdminSubContentPageCategoryFormSubmit as CategoryFormSubmit, AppAdminAdminSubContentPageAnnouncement as Announcement, AppAdminAdminSubContentPageAnnouncementsListResponse as AnnouncementsListResponse } from '@/types/pages/admin-sub';


const collectCategoryIds = (rootId: string, categories: Category[]): string[] => {
  const visited = new Set<string>();
  const queue: string[] = [rootId];

  while (queue.length) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    const children = categories.filter((cat) => cat.parent_id === current);
    if (children.length) {
      queue.push(...children.map((child) => child.id));
    }
  }

  return Array.from(visited);
};

const AdminContent = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [adCategories, setAdCategories] = useState<Category[]>([]);
  const [blogCategories, setBlogCategories] = useState<Category[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingAdCategory, setEditingAdCategory] = useState<Category | null>(null);
  const [editingBlogCategory, setEditingBlogCategory] = useState<Category | null>(null);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [announcementDialogOpen, setAnnouncementDialogOpen] = useState(false);
  const [categoryPendingDelete, setCategoryPendingDelete] = useState<
    { category: Category; type: 'ad' | 'blog' } | null
  >(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const pendingDeleteDescendants = categoryPendingDelete
    ? collectCategoryIds(
        categoryPendingDelete.category.id,
        categoryPendingDelete.type === 'ad' ? adCategories : blogCategories,
      )
    : [];
  const pendingDeleteChildCount = Math.max(pendingDeleteDescendants.length - 1, 0);

  const getSession = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      toast({
        title: 'Unauthorized',
        description: 'Please log in to continue.',
        variant: 'destructive',
      });
      navigate('/login');
    }
    return session;
  };

  const handleAuthError = (error: unknown, defaultMessage: string) => {
    let status: number | undefined;
    if (typeof error === 'object' && error !== null && 'status' in error) {
      const value = (error as Record<string, unknown>).status;
      if (typeof value === 'number') {
        status = value;
      }
    }
    const message = error instanceof Error ? error.message : undefined;
    if (status === 401 || status === 403) {
      toast({
        title: `Error ${status}`,
        description: message || 'Unauthorized',
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Error',
        description: defaultMessage,
        variant: 'destructive',
      });
    }
  };

  const fetchContent = useCallback(async () => {
    setLoading(true);

    try {
      // Fetch categories separated by type
      try {
        const [adRes, blogRes] = await Promise.all([
          supabase
            .from('ad_categories')
            .select('*')
            .eq('category_type', 'ad')
            .order('name'),
          supabase
            .from('ad_categories')
            .select('*')
            .eq('category_type', 'blog')
            .order('name'),
        ]);

        if (adRes.error) {
          console.error('Error fetching ad categories:', adRes.error.message);
          toast({
            title: 'Error',
            description: `Failed to load ad categories: ${adRes.error.message}`,
            variant: 'destructive',
          });
        } else {
          setAdCategories(((adRes.data || []) as Category[]) ?? []);
        }

        if (blogRes.error) {
          console.error('Error fetching blog categories:', blogRes.error.message);
          toast({
            title: 'Error',
            description: `Failed to load blog categories: ${blogRes.error.message}`,
            variant: 'destructive',
          });
        } else {
          setBlogCategories(((blogRes.data || []) as Category[]) ?? []);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Error fetching categories:', message);
        toast({
          title: 'Error',
          description: `Failed to load categories: ${message}`,
          variant: 'destructive',
        });
      }

      // Fetch announcements via edge function

      try {
        const { data: announcementRes, error: announcementError } = await supabase.functions.invoke(
          'admin-announcements',
          {
            body: { action: 'list' },
          },
        );

        if (announcementError) {
          console.error('Error fetching announcements:', announcementError.message);
          toast({
            title: 'Error',
            description: `Failed to load announcements: ${announcementError.message}`,
            variant: 'destructive',
          });
        } else {
          setAnnouncements((announcementRes as AnnouncementsListResponse)?.announcements || []);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Error fetching announcements:', message);
        toast({
          title: 'Error',
          description: `Failed to load announcements: ${message}`,
          variant: 'destructive',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  const createAnnouncement = async (announcementData: AnnouncementPayload) => {
    const session = await getSession();
    if (!session) return;
    try {
      const { data, error } = await supabase.functions.invoke('admin-announcements', {
        body: { action: 'create', announcementData },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) throw error;
      const newAnnouncement = (data as AnnouncementSubmissionResponse)?.announcement;
      if (newAnnouncement) {
        setAnnouncements((prev) => [newAnnouncement, ...prev]);
      }
      toast({
        title: 'Success',
        description: 'Announcement created successfully.',
      });
    } catch (error: unknown) {
      handleAuthError(error, 'Failed to create announcement.');
    }
  };

  const updateAnnouncement = async (id: string, updates: Partial<AnnouncementPayload>) => {
    const session = await getSession();
    if (!session) return;
    try {
      const { data, error } = await supabase.functions.invoke('admin-announcements', {
        body: { action: 'update', id, updates },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) throw error;
      const updated = (data as AnnouncementSubmissionResponse)?.announcement;
      if (updated) {
        setAnnouncements((prev) => prev.map((a) => (a.id === id ? updated : a)));
      }
      toast({
        title: 'Success',
        description: 'Announcement updated successfully.',
      });
    } catch (error: unknown) {
      handleAuthError(error, 'Failed to update announcement.');
    }
  };

  const deleteAnnouncement = async (id: string) => {
    const session = await getSession();
    if (!session) return;
    try {
      const { error } = await supabase.functions.invoke('admin-announcements', {
        body: { action: 'delete', id },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (error) throw error;
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      toast({
        title: 'Success',
        description: 'Announcement deleted successfully.',
      });
    } catch (error: unknown) {
      handleAuthError(error, 'Failed to delete announcement.');
    }
  };

  const handleAnnouncementSubmit = async (data: AnnouncementPayload) => {
    if (editingAnnouncement) {
      await updateAnnouncement(editingAnnouncement.id, data);
    } else {
      await createAnnouncement(data);
    }
    await fetchContent();
    setAnnouncementDialogOpen(false);
    setEditingAnnouncement(null);
  };

  const normalizeParentId = (value?: string | null) => {
    if (!value || value === 'none') return null;
    return value;
  };

  const createCategory = async (categoryData: CategoryFormSubmit, type: 'ad' | 'blog') => {
    const session = await getSession();
    if (!session) return;
    try {
      const payload = {
        name: categoryData.name,
        slug: generateCategorySlug(categoryData.name),
        description:
          categoryData.description && categoryData.description.trim().length > 0
            ? categoryData.description
            : null,
        parent_id: normalizeParentId(categoryData.parent_id),
        is_active: categoryData.is_active ?? true,
        category_type: type,
      };

      const { error } = await supabase.from('ad_categories').insert([payload]);

      if (error) throw error;
      toast({
        title: 'Success',
        description: `${type === 'ad' ? 'Ad' : 'Blog'} category created successfully.`,
      });
      await fetchContent();
    } catch (error: unknown) {
      handleAuthError(
        error,
        `Failed to create ${type === 'ad' ? 'ad' : 'blog'} category.`,
      );
    }
  };

  const updateCategory = async (id: string, updates: CategoryFormSubmit, type: 'ad' | 'blog') => {
    const session = await getSession();
    if (!session) return;
    try {
      const payload = {
        name: updates.name,
        slug: generateCategorySlug(updates.name),
        description:
          updates.description && updates.description.trim().length > 0
            ? updates.description
            : null,
        parent_id: normalizeParentId(updates.parent_id),
        is_active: updates.is_active ?? true,
        category_type: type,
      };

      const { error } = await supabase
        .from('ad_categories')
        .update(payload)
        .eq('id', id)
        .eq('category_type', type);

      if (error) throw error;
      toast({
        title: 'Success',
        description: `${type === 'ad' ? 'Ad' : 'Blog'} category updated successfully.`,
      });
      await fetchContent();
    } catch (error: unknown) {
      handleAuthError(
        error,
        `Failed to update ${type === 'ad' ? 'ad' : 'blog'} category.`,
      );
    }
  };

  const handleDeleteCategory = async () => {
    if (!categoryPendingDelete) return;
    const session = await getSession();
    if (!session) return;
    const categoryType = categoryPendingDelete.type;
    try {
      const sourceCategories = categoryType === 'ad' ? adCategories : blogCategories;
      const idsToDelete = collectCategoryIds(categoryPendingDelete.category.id, sourceCategories);

      if (idsToDelete.length === 0) {
        throw new Error('No categories found for deletion.');
      }

      if (categoryType === 'ad') {
        const { error: detachError } = await supabase
          .from('ads')
          .update({ category_id: null })
          .in('category_id', idsToDelete);

        if (detachError) throw detachError;
      }

      const { error } = await supabase
        .from('ad_categories')
        .delete()
        .in('id', idsToDelete)
        .eq('category_type', categoryType);

      if (error) throw error;

      toast({
        title: 'Success',
        description:
          categoryType === 'ad'
            ? idsToDelete.length > 1
              ? 'Ad category and any subcategories deleted. Related ads were uncategorized.'
              : 'Ad category deleted. Related ads were uncategorized.'
            : 'Blog category deleted successfully.',
      });

      setDeleteDialogOpen(false);
      setCategoryPendingDelete(null);
      await fetchContent();
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? `Failed to delete ${categoryType === 'ad' ? 'ad' : 'blog'} category: ${error.message}`
          : `Failed to delete ${categoryType === 'ad' ? 'ad' : 'blog'} category.`;
      handleAuthError(error, message);
    }
  };

  const getAnnouncementColor = (type: string) => {
    switch (type) {
      case 'info':
        return 'bg-blue-100 text-blue-800';
      case 'warning':
        return 'bg-yellow-100 text-yellow-800';
      case 'success':
        return 'bg-green-100 text-green-800';
      case 'error':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Content Management">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Content Management" subtitle="Manage categories and announcements">
      <div className="space-y-6">
        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LinkIcon className="w-5 h-5" />
              Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <Button onClick={() => navigate('/admin/blog')} className="flex items-center">
                <Plus className="w-4 h-4" />
                Manage Blog
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/blog')}
                className="flex items-center gap-2"
              >
                <Globe className="w-4 h-4" />
                View Public Blog
              </Button>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="categories" className="space-y-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="categories">Categories</TabsTrigger>
            <TabsTrigger value="announcements">Announcements</TabsTrigger>
          </TabsList>

          <TabsContent value="categories" className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle className="flex items-center space-x-2">
                    <Tag className="w-5 h-5" />
                    <span>Ad Categories</span>
                  </CardTitle>
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button>
                        <Plus className="w-4 h-4 mr-2" />
                        New Category
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Create New Ad Category</DialogTitle>
                        <DialogDescription>
                          Add a category to organize advertisements.
                        </DialogDescription>
                      </DialogHeader>
                      <CategoryForm
                        onSubmit={(data) => createCategory(data, 'ad')}
                        categories={adCategories}
                      />
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {adCategories.map((category) => (
                    <div
                      key={category.id}
                      className="flex items-center justify-between p-4 border rounded-lg"
                    >
                      <div className="flex-1">
                        <div className="flex items-center space-x-3">
                          <h3 className="font-medium">{category.name}</h3>
                          <Badge variant={category.is_active ? 'default' : 'secondary'}>
                            {category.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">
                          {category.description || 'No description available'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">Slug: /{category.slug}</p>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Dialog
                          open={editingAdCategory?.id === category.id}
                          onOpenChange={(open) => {
                            if (!open && editingAdCategory?.id === category.id) {
                              setEditingAdCategory(null);
                            }
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingAdCategory(category)}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>Edit Ad Category</DialogTitle>
                              <DialogDescription>
                                Update the category's name or settings.
                              </DialogDescription>
                            </DialogHeader>
                            <CategoryForm
                              category={editingAdCategory ?? undefined}
                              onSubmit={async (data) => {
                                await updateCategory(category.id, data, 'ad');
                                setEditingAdCategory(null);
                              }}
                              categories={adCategories}
                            />
                          </DialogContent>
                        </Dialog>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => {
                            setCategoryPendingDelete({ category, type: 'ad' });
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}

                  {adCategories.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <Tag className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No ad categories yet. Create your first category to organize ads.</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle className="flex items-center space-x-2">
                    <Tag className="w-5 h-5" />
                    <span>Blog Categories</span>
                  </CardTitle>
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="secondary">
                        <Plus className="w-4 h-4 mr-2" />
                        New Blog Category
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Create New Blog Category</DialogTitle>
                        <DialogDescription>
                          Add a category to organize blog content.
                        </DialogDescription>
                      </DialogHeader>
                      <CategoryForm
                        onSubmit={(data) => createCategory(data, 'blog')}
                        categories={blogCategories}
                      />
                    </DialogContent>
                  </Dialog>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {blogCategories.map((category) => (
                    <div
                      key={category.id}
                      className="flex items-center justify-between p-4 border rounded-lg"
                    >
                      <div className="flex-1">
                        <div className="flex items-center space-x-3">
                          <h3 className="font-medium">{category.name}</h3>
                          <Badge variant={category.is_active ? 'default' : 'secondary'}>
                            {category.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">
                          {category.description || 'No description available'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">Slug: /{category.slug}</p>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Dialog
                          open={editingBlogCategory?.id === category.id}
                          onOpenChange={(open) => {
                            if (!open && editingBlogCategory?.id === category.id) {
                              setEditingBlogCategory(null);
                            }
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingBlogCategory(category)}
                            >
                              <Edit className="w-4 h-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>Edit Blog Category</DialogTitle>
                              <DialogDescription>
                                Update the category's name or settings.
                              </DialogDescription>
                            </DialogHeader>
                            <CategoryForm
                              category={editingBlogCategory ?? undefined}
                              onSubmit={async (data) => {
                                await updateCategory(category.id, data, 'blog');
                                setEditingBlogCategory(null);
                              }}
                              categories={blogCategories}
                            />
                          </DialogContent>
                        </Dialog>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => {
                            setCategoryPendingDelete({ category, type: 'blog' });
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}

                  {blogCategories.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <Tag className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No blog categories yet. Create categories to organize articles.</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <AlertDialog
            open={deleteDialogOpen}
            onOpenChange={(open) => {
              setDeleteDialogOpen(open);
              if (!open) {
                setCategoryPendingDelete(null);
              }
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete category?</AlertDialogTitle>
                <AlertDialogDescription>
                  {categoryPendingDelete
                    ? `This will permanently remove the ${
                        categoryPendingDelete.type === 'ad' ? 'ad' : 'blog'
                      } category "${categoryPendingDelete.category.name}".`
                    : 'This will permanently remove the selected category.'}
                  {pendingDeleteChildCount > 0 && (
                    <div className="mt-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                      This category has {pendingDeleteChildCount}{' '}
                      {pendingDeleteChildCount === 1 ? 'subcategory' : 'subcategories'} that will
                      be deleted as well.
                    </div>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteCategory}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <TabsContent value="announcements" className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle className="flex items-center space-x-2">
                    <MessageSquare className="w-5 h-5" />
                    <span>Announcements</span>
                  </CardTitle>
                  <Button
                    onClick={() => {
                      setEditingAnnouncement(null);
                      setAnnouncementDialogOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    New
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {announcements.map((announcement) => (
                    <div
                      key={announcement.id}
                      className="flex items-center justify-between p-4 border rounded-lg"
                    >
                      <div className="flex-1">
                        <div className="flex items-center space-x-3">
                          <h3 className="font-medium">{announcement.title}</h3>
                          <Badge className={getAnnouncementColor(announcement.type)}>
                            {announcement.type}
                          </Badge>
                          <Badge variant={announcement.is_active ? 'default' : 'secondary'}>
                            {announcement.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">{announcement.content}</p>
                        <div className="flex items-center space-x-4 mt-2 text-xs text-muted-foreground">
                          <span>Target: {announcement.target_audience}</span>
                          <span>
                            Start:{' '}
                            {announcement.starts_at
                              ? new Date(announcement.starts_at).toLocaleDateString()
                              : 'N/A'}
                          </span>
                          <span>
                            End:{' '}
                            {announcement.ends_at
                              ? new Date(announcement.ends_at).toLocaleDateString()
                              : 'N/A'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingAnnouncement(announcement);
                            setAnnouncementDialogOpen(true);
                          }}
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => deleteAnnouncement(announcement.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}

                  {announcements.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <MessageSquare className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No announcements yet. Create announcements to communicate with users.</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Dialog
              open={announcementDialogOpen}
              onOpenChange={(open) => {
                setAnnouncementDialogOpen(open);
                if (!open) setEditingAnnouncement(null);
              }}
            >
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>
                    {editingAnnouncement ? 'Edit Announcement' : 'Create Announcement'}
                  </DialogTitle>
                  <DialogDescription>Compose site-wide announcements for users.</DialogDescription>
                </DialogHeader>
                <AnnouncementForm
                  announcement={editingAnnouncement || undefined}
                  onSubmit={handleAnnouncementSubmit}
                />
              </DialogContent>
            </Dialog>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default AdminContent;

