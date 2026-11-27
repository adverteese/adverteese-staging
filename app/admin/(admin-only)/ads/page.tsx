'use client';

import Image from 'next/image';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SubscriptionBadge } from '@/components/ui/subscription-badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RejectAdDialog } from '@/components/admin/RejectAdDialog';
import { useToast } from '@/hooks/use-toast';
import logger from '@/lib/logger';
import {
  Target,
  Search,
  Filter,
  MoreHorizontal,
  Eye,
  Check,
  X,
  Clock,
  Edit,
  Pause,
  Trash2,
  Images,
  Star,
  StarOff,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const extractErrorMessage = (value: unknown): string | undefined => {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'message' in value) {
    const msg = (value as { message?: unknown }).message;
    return typeof msg === 'string' ? msg : undefined;
  }
  return undefined;
};
import { Label } from '@/components/ui/label';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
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
import { ImageGallery } from '@/components/ads/ImageGallery';
import { AdStatusDashboard } from '@/components/ads/AdStatusDashboard';
import {
  BusinessHoursField,
  BUSINESS_HOUR_DAYS,
  type BusinessHours,
} from '@/components/ads/BusinessHoursField';
import type { SocialLinks } from '@/components/ads/PlatformAdapters';
import { isFeatureActive, remainingFeatureDays, MAX_FEATURE_DAYS } from '@/utils/featuredAds';
import {
  normalizeBusinessHours,
  type BusinessHours as RawBusinessHours,
} from '@/utils/normalizeBusinessHours';
import type { AppAdminAdminOnlyAdsPageAdFormData as AdFormData, AppAdminAdminOnlyAdsPageAdImage as AdImage, AppAdminAdminOnlyAdsPageAdPlatformPublication as AdPlatformPublication, AppAdminAdminOnlyAdsPagePublicationMetadata as PublicationMetadata, AppAdminAdminOnlyAdsPageAd as Ad } from '@/types/pages/admin-only';


export const adFormSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().min(1, 'Description is required'),
  cta_text: z.string().optional(),
  cta_url: z.string().url().optional().or(z.literal('')),
  services: z.string().optional(),
  business_hours: z
    .record(
      z.object({
        open: z.string(),
        close: z.string(),
        closed: z.boolean(),
      }),
    )
    .optional(),
  social_links: z.record(z.string()).optional(),
  target_audience: z.string().optional(),
  budget: z.string().optional(),
  audience_demographics: z.string().optional(),
  status: z.enum(['draft', 'pending_approval', 'approved', 'rejected', 'paused', 'expired']),
  rejection_reason: z.string().optional(),
});

const createDefaultBusinessHours = (): BusinessHours =>
  BUSINESS_HOUR_DAYS.reduce((acc, day) => {
    acc[day] = { open: '', close: '', closed: false };
    return acc;
  }, {} as BusinessHours);

const normalizeBusinessHoursForForm = (hours?: RawBusinessHours | null): BusinessHours => {
  const normalized = normalizeBusinessHours(hours ?? {});
  const defaults = createDefaultBusinessHours();
  BUSINESS_HOUR_DAYS.forEach((day) => {
    const dayHours = normalized[day];
    if (dayHours) {
      defaults[day] = {
        open: dayHours.open ?? '',
        close: dayHours.close ?? '',
        closed: dayHours.closed ?? false,
      };
    }
  });
  return defaults;
};

const defaultSocialLinks: SocialLinks = {
  website: '',
  phone: '',
  email: '',
  address: '',
  facebook: '',
  x: '',
  instagram: '',
  linkedin: '',
};

const socialLinkFields = [
  { key: 'website', label: 'Website' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'address', label: 'Address' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'x', label: 'X / Twitter' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'linkedin', label: 'LinkedIn' },
] as const;

const normalizeSocialLinks = (links: unknown): SocialLinks => {
  const src = (links || {}) as Record<string, string>;
  const normalized: SocialLinks = { ...defaultSocialLinks, ...src };
  if (src.twitter && !src.x) {
    normalized.x = src.twitter;
    delete (normalized as Record<string, string>).twitter;
  }
  return normalized;
};

const AdManagement = () => {
  const { toast } = useToast();
  const [ads, setAds] = useState<Ad[]>([]);
  const [filteredAds, setFilteredAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedAd, setSelectedAd] = useState<Ad | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedAdImages, setSelectedAdImages] = useState<AdImage[]>([]);
  const [selectedAdIds, setSelectedAdIds] = useState<string[]>([]);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [featureAdminDialogOpen, setFeatureAdminDialogOpen] = useState(false);
  const [adminFeatureDays, setAdminFeatureDays] = useState<number>(7);
  const [adminFeatureLoading, setAdminFeatureLoading] = useState(false);
  const [adminFeatureError, setAdminFeatureError] = useState<string | null>(null);
  const [adToAdminFeature, setAdToAdminFeature] = useState<Ad | null>(null);
  const [statusAction, setStatusAction] = useState<{ adId: string; status: Ad['status'] } | null>(
    null,
  );
  const [rejectTarget, setRejectTarget] = useState<Ad | null>(null);
  // Edit Ad dialog: this screen is also used by support to correct or
  // override a client's ad directly on their behalf (e.g. mid support
  // chat), not only to tidy up records. These guard that path specifically
  // when a status change is involved.
  const [identityVerified, setIdentityVerified] = useState(false);
  const [skipApprovalEmail, setSkipApprovalEmail] = useState(false);
  const [notifyUpdateReady, setNotifyUpdateReady] = useState(true);

  const form = useForm<AdFormData>({
    resolver: zodResolver(adFormSchema),
    defaultValues: {
      title: '',
      description: '',
      cta_text: '',
      cta_url: '',
      services: '',
      business_hours: createDefaultBusinessHours(),
      social_links: defaultSocialLinks,
      target_audience: '',
      budget: '',
      audience_demographics: '',
      status: 'draft',
      rejection_reason: '',
    },
  });

  const fetchAds = useCallback(async () => {
    try {
      logger.debug('Fetching ads for admin via edge function');
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: { action: 'list' },
      });

      if (error) {
        logger.error('Error fetching ads', error);
        toast({
          title: 'Error',
          description: 'Failed to fetch ads',
          variant: 'destructive',
        });
        setAds([]);
        setSelectedAdIds([]);
        return;
      }

      const adsData = (data as { ads: Ad[] })?.ads ?? [];
      setAds(adsData);
      setSelectedAdIds((prev) => prev.filter((id) => adsData.some((ad) => ad.id === id)));
    } catch (error) {
      logger.error('Error fetching ads', error);
      toast({
        title: 'Error',
        description: 'Failed to fetch ads',
        variant: 'destructive',
      });
      setAds([]);
      setSelectedAdIds([]);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const filterAds = useCallback(() => {
    let filtered = ads;

    if (searchTerm) {
      filtered = filtered.filter(
        (ad) =>
          ad.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
          ad.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
          ad.profiles?.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          ad.profiles?.last_name.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((ad) => ad.status === statusFilter);
    }

    setFilteredAds(filtered);
  }, [ads, searchTerm, statusFilter]);

  useEffect(() => {
    fetchAds();
  }, [fetchAds]);

  useEffect(() => {
    filterAds();
  }, [filterAds]);

  const removeAdsFromState = (ids: string[]) => {
    if (!ids.length) return;
    setAds((prev) => prev.filter((ad) => !ids.includes(ad.id)));
    setSelectedAdIds((prev) => prev.filter((id) => !ids.includes(id)));
    if (selectedAd && ids.includes(selectedAd.id)) {
      setSelectedAd(null);
      setSelectedAdImages([]);
    }
  };

  const updateAdInState = (updated: Ad) => {
    setAds((prev) => prev.map((ad) => (ad.id === updated.id ? { ...ad, ...updated } : ad)));
    if (selectedAd?.id === updated.id) {
      if (updated.ad_images) {
        setSelectedAdImages(updated.ad_images);
      }
      setSelectedAd({ ...selectedAd, ...updated });
    }
  };

  const toggleAdSelection = (adId: string, checked: boolean) => {
    setSelectedAdIds((prev) => {
      if (checked) {
        if (prev.includes(adId)) {
          return prev;
        }
        return [...prev, adId];
      }
      return prev.filter((id) => id !== adId);
    });
  };

  const toggleSelectAllVisible = (checked: boolean) => {
    const visibleIds = filteredAds.map((ad) => ad.id);
    if (checked) {
      setSelectedAdIds((prev) => {
        const next = new Set(prev);
        visibleIds.forEach((id) => next.add(id));
        return Array.from(next);
      });
    } else {
      const visibleSet = new Set(visibleIds);
      setSelectedAdIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    }
  };

  const clearSelection = () => setSelectedAdIds([]);

  const handleStatusChange = async (adId: string, newStatus: Ad['status'], reason?: string) => {
    setStatusAction({ adId, status: newStatus });
    try {
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: {
          action: 'update_status',
          ad_id: adId,
          status: newStatus,
          rejection_reason: reason || null,
        },
      });

      if (data?.error === 'user_ad_limit_reached') {
        toast({
          title: 'Ad Limit Reached',
          description: 'User has reached the ad limit for their current plan',
          variant: 'destructive',
        });
        return;
      }

      if (error || data?.error) {
        const message =
          extractErrorMessage(data?.error) || extractErrorMessage(error) || 'Failed to update ad status';
        toast({
          title: 'Error',
          description: message || 'Failed to update ad status',
          variant: 'destructive',
        });
        return;
      }

      const warnings: string[] = [];
      if (data?.publishError) {
        warnings.push(
          typeof data.publishError === 'string'
            ? data.publishError
            : data.publishError?.message || 'Automatic publishing failed',
        );
      }
      if (data?.emailError) {
        warnings.push(
          typeof data.emailError === 'string'
            ? data.emailError
            : data.emailError?.message || 'Approval email could not be sent',
        );
      }
      const updated = (data as { ad: Ad })?.ad;

      if (updated) {
        updateAdInState(updated);
      }
      toast({
        title: warnings.length > 0 ? 'Ad updated with warnings' : 'Success',
        description:
          warnings.length > 0 ? warnings.join(' • ') : `Ad ${newStatus} successfully`,
        variant: warnings.length > 0 ? 'destructive' : 'default',
      });
    } catch (error) {
      logger.error('Error updating ad status', error);
      const message = error instanceof Error ? error.message : 'Failed to update ad status';
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setStatusAction(null);
    }
  };

  const handleEditAd = async (data: AdFormData) => {
    if (!selectedAd) return;

    // Status is handled as a separate, deliberate step from editing the
    // ad's content: content edits always just save; a status change only
    // goes through when admin has confirmed the client's identity, and it
    // runs through the same proper pipeline the quick approve/reject
    // buttons use (notifies the client and actually publishes), so this
    // screen can't silently diverge from those.
    const isStatusChange = data.status !== selectedAd.status;
    if (isStatusChange && !identityVerified) {
      toast({
        title: "Identity not confirmed",
        description:
          "Please confirm you've verified the client's identity before changing status.",
        variant: 'destructive',
      });
      return;
    }

    try {
      const businessHours = data.business_hours || null;
      const socialLinks =
        data.social_links && Object.values(data.social_links).some((v) => v && v !== '')
          ? data.social_links
          : null;

      const { data: resp, error } = await supabase.functions.invoke('admin-ads', {
        body: {
          action: 'update',
          id: selectedAd.id,
          updates: {
            title: data.title,
            description: data.description,
            cta_text: data.cta_text || null,
            cta_url: data.cta_url || null,
            services: data.services
              ? data.services
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : null,
            business_hours: businessHours,
            social_links: socialLinks,
            target_audience: data.target_audience || null,
            budget: data.budget ? parseFloat(data.budget) : null,
            audience_demographics: data.audience_demographics || null,
          },
        },
      });

      if (error) throw error;
      let updated = (resp as { ad: Ad })?.ad;

      if (isStatusChange) {
        const { data: statusResp, error: statusError } = await supabase.functions.invoke(
          'admin-ads',
          {
            body: {
              action: 'update_status',
              ad_id: selectedAd.id,
              status: data.status,
              rejection_reason: data.status === 'rejected' ? data.rejection_reason || null : null,
              // Only meaningful when the new status is 'approved': skips the
              // email because the client already knows, live, on this chat.
              skip_client_email: data.status === 'approved' ? skipApprovalEmail : false,
              // Only meaningful when sending something back to
              // 'pending_approval': lets the client know a correction is
              // waiting on them to review and publish themselves.
              notify_update_ready: data.status === 'pending_approval' ? notifyUpdateReady : false,
            },
          },
        );
        if (statusError) throw statusError;
        const statusUpdated = (statusResp as { ad: Ad; publishError?: string; emailError?: string })
          ?.ad;
        if (statusUpdated) {
          updated = statusUpdated;
        }
        const statusErrors = statusResp as { publishError?: string; emailError?: string } | null;
        if (statusErrors?.publishError) {
          toast({
            title: 'Ad status updated, but publishing had an issue',
            description: statusErrors.publishError,
            variant: 'destructive',
          });
        } else if (statusErrors?.emailError) {
          toast({
            title: 'Ad status updated, but the client notification had an issue',
            description: statusErrors.emailError,
            variant: 'destructive',
          });
        }
      }

      if (updated) {
        updateAdInState(updated);
      }
      toast({ title: 'Success', description: 'Ad updated successfully' });
      setIsEditDialogOpen(false);
      setSelectedAd(null);
      setSelectedAdImages([]);
    } catch (error) {
      logger.error('Error updating ad', error);
      toast({
        title: 'Error',
        description: 'Failed to update ad',
        variant: 'destructive',
      });
    }
  };

  const handleDeleteAd = async () => {
    if (!selectedAd) return;

    try {
      const { error } = await supabase.functions.invoke('admin-ads', {
        body: { action: 'delete', id: selectedAd.id },
      });

      if (error) throw error;

      removeAdsFromState([selectedAd.id]);
      toast({ title: 'Success', description: 'Ad deleted successfully' });
    } catch (error) {
      logger.error('Error deleting ad', error);
      toast({
        title: 'Error',
        description: 'Failed to delete ad',
        variant: 'destructive',
      });
    } finally {
      setIsDeleteDialogOpen(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedAdIds.length) return;
    try {
      setBulkDeleteLoading(true);
      const { error } = await supabase.functions.invoke('admin-ads', {
        body: { action: 'bulk_delete', ids: selectedAdIds },
      });
      if (error) throw error;
      removeAdsFromState(selectedAdIds);
      toast({
        title: 'Ads deleted',
        description: `${selectedAdIds.length} ad${selectedAdIds.length === 1 ? '' : 's'} deleted successfully.`,
      });
    } catch (error) {
      logger.error('Error deleting ads', error);
      toast({
        title: 'Error',
        description: 'Failed to delete selected ads',
        variant: 'destructive',
      });
    } finally {
      setBulkDeleteLoading(false);
      setIsBulkDeleteDialogOpen(false);
    }
  };

  const openAdminFeatureDialog = (ad: Ad) => {
    setAdToAdminFeature(ad);
    const defaultDays =
      ad.featured_days && ad.featured_days > 0
        ? Math.min(MAX_FEATURE_DAYS, ad.featured_days)
        : 7;
    setAdminFeatureDays(defaultDays);
    setAdminFeatureError(null);
    setFeatureAdminDialogOpen(true);
  };

  const closeAdminFeatureDialog = () => {
    setFeatureAdminDialogOpen(false);
    setAdToAdminFeature(null);
    setAdminFeatureDays(7);
    setAdminFeatureError(null);
  };

  const handleAdminFeatureSubmit = async () => {
    if (!adToAdminFeature) return;
    const targetAd = adToAdminFeature;
    const sanitizedDays =
      Number.isFinite(adminFeatureDays) && adminFeatureDays > 0 ? adminFeatureDays : 7;
    const clampedDays = Math.min(MAX_FEATURE_DAYS, Math.trunc(sanitizedDays));
    try {
      setAdminFeatureLoading(true);
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: {
          action: 'feature',
          id: adToAdminFeature.id,
          featured: true,
          days: clampedDays,
        },
      });
      if (error || data?.error) {
        throw error || new Error(data?.error || 'Unknown error');
      }
      const updated = (data as { ad: Ad })?.ad;
      if (updated) {
        updateAdInState(updated);
      }
      if (targetAd) {
        toast({
          title: 'Featured',
          description: `Ad "${targetAd.title}" is now featured for ${clampedDays} day${
            clampedDays === 1 ? '' : 's'
          }.`,
        });
      }
      closeAdminFeatureDialog();
    } catch (error) {
      logger.error('Error featuring ad', error);
      setAdminFeatureError(
        error instanceof Error ? error.message : 'Failed to feature ad. Please try again.',
      );
    } finally {
      setAdminFeatureLoading(false);
    }
  };

  const handleAdminRemoveFeatured = async (ad: Ad) => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: {
          action: 'feature',
          id: ad.id,
          featured: false,
        },
      });
      if (error || data?.error) {
        throw error || new Error(data?.error || 'Unknown error');
      }
      const updated = (data as { ad: Ad })?.ad;
      if (updated) {
        updateAdInState(updated);
      }
      toast({
        title: 'Removed from featured',
        description: `Ad "${ad.title}" is no longer marked as featured.`,
      });
    } catch (error) {
      logger.error('Error removing featured status', error);
      toast({
        title: 'Error',
        description: 'Failed to remove featured status.',
        variant: 'destructive',
      });
    }
  };

  const openEditDialog = (ad: Ad) => {
    setSelectedAd(ad);
    setSelectedAdImages(ad.ad_images || []);
    form.reset({
      title: ad.title,
      description: ad.description,
      cta_text: ad.cta_text || '',
      cta_url: ad.cta_url || '',
      services: ad.services ? ad.services.join(', ') : '',
      business_hours: ad.business_hours
        ? normalizeBusinessHoursForForm(ad.business_hours as RawBusinessHours)
        : createDefaultBusinessHours(),
      social_links: ad.social_links ? normalizeSocialLinks(ad.social_links) : defaultSocialLinks,
      target_audience: ad.target_audience || '',
      budget: ad.budget?.toString() || '',
      audience_demographics: ad.audience_demographics || '',
      status: ad.status,
      rejection_reason: ad.rejection_reason || '',
    });
    setIdentityVerified(false);
    setSkipApprovalEmail(false);
    setNotifyUpdateReady(true);
    setIsEditDialogOpen(true);
  };

  const handleImagesChange = (
    images: {
      id?: string;
      image_url: string;
      display_order: number;
      is_primary: boolean;
    }[],
  ) => {
    setSelectedAdImages(images as AdImage[]);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-green-100 text-green-800';
      case 'pending_approval':
        return 'bg-yellow-100 text-yellow-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      case 'draft':
        return 'bg-gray-100 text-gray-800';
      case 'paused':
        return 'bg-blue-100 text-blue-800';
      case 'expired':
        return 'bg-orange-100 text-orange-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <Check className="w-4 h-4" />;
      case 'pending_approval':
        return <Clock className="w-4 h-4" />;
      case 'rejected':
        return <X className="w-4 h-4" />;
      case 'paused':
        return <Pause className="w-4 h-4" />;
      default:
        return <Edit className="w-4 h-4" />;
    }
  };

  const platformIcons: Record<string, string> = {
    google_ads: '🔍',
    facebook_ads: '📘',
    instagram_ads: '📸',
    tiktok_ads: '🎵',
    youtube_ads: '🎥',
  };

  const getPublicationStatusColor = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-green-100 text-green-800';
      case 'publishing':
        return 'bg-blue-100 text-blue-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'paused':
        return 'bg-blue-100 text-blue-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'expired':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const selectedCount = selectedAdIds.length;
  const visibleSelectedCount = filteredAds.filter((ad) => selectedAdIds.includes(ad.id)).length;
  const allVisibleSelected = filteredAds.length > 0 && visibleSelectedCount === filteredAds.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  if (loading) {
    return (
      <DashboardLayout title="Ad Management">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Ad Management" subtitle="Review and manage user advertisements">
      <div className="space-y-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-yellow-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Pending Review</p>
                  <p className="text-2xl font-bold">
                    {ads.filter((ad) => ad.status === 'pending_approval').length}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <Check className="w-4 h-4 text-green-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Approved</p>
                  <p className="text-2xl font-bold">
                    {ads.filter((ad) => ad.status === 'approved').length}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <X className="w-4 h-4 text-red-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Rejected</p>
                  <p className="text-2xl font-bold">
                    {ads.filter((ad) => ad.status === 'rejected').length}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <Target className="w-4 h-4 text-blue-600" />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Ads</p>
                  <p className="text-2xl font-bold">{ads.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Filter className="w-5 h-5" />
              <span>Filters</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4 md:flex-row md:items-end">
              <div className="flex-1 min-w-0">
                <Label htmlFor="search">Search Ads</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="search"
                    placeholder="Search by title, description, or user..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="md:w-[220px]">
                <Label htmlFor="status-filter">Filter by Status</Label>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-full md:w-[180px]">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="pending_approval">Pending Review</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Ads Table */}
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <Target className="w-5 h-5" />
                <span>Advertisements ({filteredAds.length})</span>
              </div>
              <Badge variant="outline" className="text-xs">
                {ads.length} total records
              </Badge>
            </CardTitle>
            <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
              <div className="text-sm text-muted-foreground">
                {selectedCount > 0
                  ? `${selectedCount} ad${selectedCount === 1 ? '' : 's'} selected`
                  : 'Select ads to enable bulk actions'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearSelection}
                  disabled={!selectedCount}
                >
                  Clear Selection
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setIsBulkDeleteDialogOpen(true)}
                  disabled={!selectedCount}
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  Delete Selected
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="md:hidden space-y-4">
                {filteredAds.map((ad) => {
                  const featuredActive = isFeatureActive(ad.featured_until ?? null);
                  const featuredDaysRemaining = remainingFeatureDays(ad.featured_until ?? null);
                  const featuredEndsOn = ad.featured_until ? new Date(ad.featured_until) : null;
                  const isSelected = selectedAdIds.includes(ad.id);
                  const truncatedDescription =
                    ad.description && ad.description.length > 120
                      ? `${ad.description.substring(0, 120)}...`
                      : ad.description || 'No description provided.';
                  return (
                    <div
                      key={ad.id}
                      className={`border rounded-lg p-4 space-y-4 bg-card ${
                        featuredActive ? 'border-primary/40' : ''
                      } ${isSelected ? 'ring-2 ring-primary/40' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(value) => toggleAdSelection(ad.id, value === true)}
                          aria-label={`Select ${ad.title}`}
                        />
                        <div className="flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium leading-tight break-words">{ad.title}</p>
                            <Badge className={getStatusColor(ad.status)}>
                              <div className="flex items-center space-x-1">
                                {getStatusIcon(ad.status)}
                                <span className="capitalize">{ad.status.replace('_', ' ')}</span>
                              </div>
                            </Badge>
                            {featuredActive && (
                              <Badge className="bg-primary/10 text-primary border border-primary/20 flex items-center gap-1">
                                <Star className="w-3 h-3" />
                                Featured
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground break-words">
                            {truncatedDescription}
                          </p>
                          {featuredActive && featuredEndsOn && (
                            <p className="text-xs text-primary">
                              Featured until {featuredEndsOn.toLocaleString()} (
                              {featuredDaysRemaining} day
                              {featuredDaysRemaining === 1 ? '' : 's'} left)
                            </p>
                          )}
                          {!featuredActive && ad.featured_until && (
                            <p className="text-xs text-muted-foreground">
                              Featured expired on {new Date(ad.featured_until).toLocaleString()}
                            </p>
                          )}
                          <div className="space-y-2 text-sm">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">Created</span>
                              <span>{new Date(ad.created_at).toLocaleDateString()}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">Performance</span>
                              <span>
                                {ad.views_count} views · {ad.clicks_count} clicks
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <div>
                            <p className="text-sm font-medium">
                              {ad.profiles?.first_name} {ad.profiles?.last_name}
                            </p>
                            <p className="text-xs text-muted-foreground break-words">
                              {ad.profiles?.email}
                            </p>
                          </div>
                          <SubscriptionBadge
                            isActive={
                              ad.user_subscriptions?.[0]?.status === 'active' ||
                              ad.profiles?.role === 'admin'
                            }
                            planTier={
                              ad.profiles?.role === 'admin'
                                ? 'admin'
                                : ad.user_subscriptions?.[0]?.subscription_plans?.tier
                            }
                            planName={
                              ad.profiles?.role === 'admin'
                                ? 'Admin Access'
                                : ad.user_subscriptions?.[0]?.subscription_plans?.name
                            }
                            showTooltip={false}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {ad.ad_platform_publications && ad.ad_platform_publications.length > 0 ? (
                            ad.ad_platform_publications.map((pub) => (
                              <Badge
                                key={pub.platform}
                                className={getPublicationStatusColor(pub.status)}
                              >
                                <div className="flex items-center gap-1">
                                  <span>{platformIcons[pub.platform] || '📊'}</span>
                                  <span className="capitalize">{pub.status.replace('_', ' ')}</span>
                                </div>
                              </Badge>
                            ))
                          ) : (
                            <Badge variant="outline">N/A</Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedAd(ad);
                              setIsViewDialogOpen(true);
                            }}
                          >
                            <Eye className="mr-2 h-4 w-4" />
                            View
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => openEditDialog(ad)}>
                            <Edit className="mr-2 h-4 w-4" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openAdminFeatureDialog(ad)}
                          >
                            <Star className="mr-2 h-4 w-4" />
                            {featuredActive ? 'Extend Featured' : 'Set Featured'}
                          </Button>
                          {featuredActive && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleAdminRemoveFeatured(ad)}
                            >
                              <StarOff className="mr-2 h-4 w-4" />
                              Remove Featured
                            </Button>
                          )}
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              setSelectedAd(ad);
                              setIsDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </Button>
                        </div>
                        {ad.status === 'pending_approval' && (
                          <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleStatusChange(ad.id, 'approved')}
                            disabled={statusAction?.adId === ad.id}
                          >
                            <Check className="mr-2 h-4 w-4" />
                            {statusAction?.adId === ad.id && statusAction.status === 'approved'
                              ? 'Approving...'
                              : 'Approve'}
                          </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setRejectTarget(ad)}
                            >
                              <X className="mr-2 h-4 w-4" /> Reject
                            </Button>
                          </div>
                        )}
                        {ad.status === 'approved' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleStatusChange(ad.id, 'pending_approval')}
                          >
                            <Clock className="mr-2 h-4 w-4" /> Revert
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[40px]">
                          <Checkbox
                            checked={
                              allVisibleSelected
                                ? true
                                : someVisibleSelected
                                  ? 'indeterminate'
                                  : false
                            }
                            onCheckedChange={(value) => toggleSelectAllVisible(value === true)}
                            aria-label="Select all ads"
                          />
                        </TableHead>
                        <TableHead>Ad</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Publishing</TableHead>
                        <TableHead>Performance</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                  <TableBody>
                    {filteredAds.map((ad) => {
                      const featuredActive = isFeatureActive(ad.featured_until ?? null);
                      const featuredDaysRemaining = remainingFeatureDays(ad.featured_until ?? null);
                      const featuredEndsOn = ad.featured_until ? new Date(ad.featured_until) : null;
                      const isSelected = selectedAdIds.includes(ad.id);
                      const truncatedDescription =
                        ad.description && ad.description.length > 80
                          ? `${ad.description.substring(0, 80)}...`
                          : ad.description || 'No description provided.';
                      const rowClasses = [
                        featuredActive ? 'border-l-4 border-primary/60' : '',
                        isSelected ? 'bg-muted/40' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <TableRow key={ad.id} className={rowClasses || undefined}>
                          <TableCell className="w-[40px]">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(value) => toggleAdSelection(ad.id, value === true)}
                              aria-label={`Select ${ad.title}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-medium">{ad.title}</p>
                                {featuredActive && (
                                  <Badge className="bg-primary/10 text-primary border border-primary/20 flex items-center gap-1">
                                    <Star className="w-3 h-3" />
                                    Featured
                                  </Badge>
                                )}
                              </div>
                              <p className="text-sm text-muted-foreground">{truncatedDescription}</p>
                              {featuredActive && featuredEndsOn && (
                                <p className="text-xs text-primary">
                                  Featured until {featuredEndsOn.toLocaleString()} (
                                  {featuredDaysRemaining} day
                                  {featuredDaysRemaining === 1 ? '' : 's'} left)
                                </p>
                              )}
                              {!featuredActive && ad.featured_until && (
                                <p className="text-xs text-muted-foreground">
                                  Featured expired on {new Date(ad.featured_until).toLocaleString()}
                                </p>
                              )}
                            </div>
                          </TableCell>
                        <TableCell>
                          <div>
                            <div className="flex items-center gap-2">
                              <div>
                                <p className="font-medium">
                                  {ad.profiles?.first_name} {ad.profiles?.last_name}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  {ad.profiles?.email}
                                </p>
                              </div>
                              <SubscriptionBadge
                                isActive={
                                  ad.user_subscriptions?.[0]?.status === 'active' ||
                                  ad.profiles?.role === 'admin'
                                }
                                planTier={
                                  ad.profiles?.role === 'admin'
                                    ? 'admin'
                                    : ad.user_subscriptions?.[0]?.subscription_plans?.tier
                                }
                                planName={
                                  ad.profiles?.role === 'admin'
                                    ? 'Admin Access'
                                    : ad.user_subscriptions?.[0]?.subscription_plans?.name
                                }
                                showTooltip={false}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={getStatusColor(ad.status)}>
                            <div className="flex items-center space-x-1">
                              {getStatusIcon(ad.status)}
                              <span>{ad.status.replace('_', ' ')}</span>
                            </div>
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {ad.ad_platform_publications &&
                            ad.ad_platform_publications.length > 0 ? (
                              ad.ad_platform_publications.map((pub) => (
                                <Badge
                                  key={pub.platform}
                                  className={getPublicationStatusColor(pub.status)}
                                >
                                  <div className="flex items-center gap-1">
                                    <span>{platformIcons[pub.platform] || '📊'}</span>
                                    <span className="capitalize">
                                      {pub.status.replace('_', ' ')}
                                    </span>
                                  </div>
                                </Badge>
                              ))
                            ) : (
                              <Badge variant="outline">N/A</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <p>{ad.views_count} views</p>
                            <p>{ad.clicks_count} clicks</p>
                          </div>
                        </TableCell>
                        <TableCell>{new Date(ad.created_at).toLocaleDateString()}</TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <span className="sr-only">Open menu</span>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Actions</DropdownMenuLabel>
                              <DropdownMenuItem
                                onClick={() => {
                                  setSelectedAd(ad);
                                  setIsViewDialogOpen(true);
                                }}
                              >
                                <Eye className="mr-2 h-4 w-4" />
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openEditDialog(ad)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Edit Ad
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => openAdminFeatureDialog(ad)}>
                                <Star className="mr-2 h-4 w-4" />
                                {featuredActive ? 'Extend Featured' : 'Set as Featured'}
                              </DropdownMenuItem>
                              {featuredActive && (
                                <DropdownMenuItem onClick={() => handleAdminRemoveFeatured(ad)}>
                                  <StarOff className="mr-2 h-4 w-4" />
                                  Remove Featured
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => {
                                  setSelectedAd(ad);
                                  setIsDeleteDialogOpen(true);
                                }}
                                className="text-red-600"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete Ad
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {ad.status === 'pending_approval' && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() => handleStatusChange(ad.id, 'approved')}
                                    className="text-green-600"
                                    disabled={statusAction?.adId === ad.id}
                                  >
                                    <Check className="mr-2 h-4 w-4" />
                                    {statusAction?.adId === ad.id && statusAction.status === 'approved'
                                      ? 'Approving...'
                                      : 'Approve'}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => setRejectTarget(ad)}
                                    className="text-red-600"
                                  >
                                    <X className="mr-2 h-4 w-4" />
                                    Reject
                                  </DropdownMenuItem>
                                </>
                              )}
                              {ad.status === 'approved' && (
                                <DropdownMenuItem
                                  onClick={() => handleStatusChange(ad.id, 'pending_approval')}
                                >
                                  <Clock className="mr-2 h-4 w-4" />
                                  Revert to Pending
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>

            {filteredAds.length === 0 && (
              <div className="text-center py-8">
                <Target className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No ads found</h3>
                <p className="text-muted-foreground">
                  Try adjusting your search or filter criteria
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* View Ad Dialog */}
        <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Ad Details</DialogTitle>
              <DialogDescription>
                Review advertisement details and manage approval status.
              </DialogDescription>
            </DialogHeader>
            {selectedAd && (
              <div className="space-y-4">
                {selectedAd.image_url && (
                  <div className="w-full">
                    <Image unoptimized width={1200} height={800}
                      src={selectedAd.image_url}
                      alt={selectedAd.title}
                      className="w-full h-48 object-cover rounded-lg"
                    />
                  </div>
                )}
                <div className="grid gap-4">
                  <div>
                    <Label className="text-sm font-medium">Title</Label>
                    <p className="text-sm">{selectedAd.title}</p>
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Description</Label>
                    <p className="text-sm">{selectedAd.description}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm font-medium">Call-to-Action Text</Label>
                      <p className="text-sm">{selectedAd.cta_text || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">CTA URL</Label>
                      <p className="text-sm">{selectedAd.cta_url || 'N/A'}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <Label className="text-sm font-medium">Status</Label>
                      <Badge className={getStatusColor(selectedAd.status)}>
                        {selectedAd.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Views</Label>
                      <p className="text-sm">{selectedAd.views_count}</p>
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Clicks</Label>
                      <p className="text-sm">{selectedAd.clicks_count}</p>
                    </div>
                  </div>
                  <div>
                    <Label className="text-sm font-medium">User</Label>
                    <p className="text-sm">
                      {selectedAd.profiles?.first_name} {selectedAd.profiles?.last_name}(
                      {selectedAd.profiles?.email})
                    </p>
                  </div>

                  {selectedAd.ad_platform_publications &&
                    selectedAd.ad_platform_publications.length > 0 && (
                      <div className="col-span-full">
                        <AdStatusDashboard
                          adTitle={selectedAd.title}
                          publications={selectedAd.ad_platform_publications as any}
                          isReadOnly
                        />
                      </div>
                    )}

                  {/* Gallery Images */}
                  {selectedAd.ad_images && selectedAd.ad_images.length > 0 && (
                    <div>
                      <Label className="text-sm font-medium">
                        Gallery Images ({selectedAd.ad_images.length})
                      </Label>
                      <div className="flex gap-2 mt-2 flex-wrap">
                        {selectedAd.ad_images.map((image, index) => (
                          <div key={image.id} className="relative group">
                            <Image unoptimized width={1200} height={800}
                              src={image.image_url}
                              alt={`Ad image ${index + 1}`}
                              className="w-16 h-16 rounded object-cover border"
                            />
                            {image.is_primary && (
                              <div className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs px-1 py-0.5 rounded">
                                Primary
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {selectedAd.status === 'pending_approval' && (
                  <div className="flex space-x-2 pt-4">
                    <Button
                      onClick={async () => {
                        await handleStatusChange(selectedAd.id, 'approved');
                        setIsViewDialogOpen(false);
                      }}
                      className="bg-green-600 hover:bg-green-700"
                      disabled={statusAction?.adId === selectedAd.id}
                    >
                      <Check className="w-4 h-4 mr-2" />
                      {statusAction?.adId === selectedAd.id && statusAction.status === 'approved'
                        ? 'Approving...'
                        : 'Approve'}
                    </Button>
                    <Button
                      onClick={() => setRejectTarget(selectedAd)}
                      variant="destructive"
                    >
                      <X className="w-4 h-4 mr-2" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Edit Ad Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Advertisement</DialogTitle>
              <DialogDescription>
                Modify advertisement details, status, and gallery images.
              </DialogDescription>
            </DialogHeader>
            {selectedAd && (
              <Form {...form}>
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <strong>This is a direct override tool.</strong> Use it to correct or publish a
                  client&apos;s ad on their behalf — typically while verifying and helping them through a
                  support ticket or email. Only change the status below after you&apos;ve confirmed
                  you&apos;re dealing with the actual client.
                </div>
                <form onSubmit={form.handleSubmit(handleEditAd)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Title</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                          <Textarea {...field} rows={3} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="cta_text"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>CTA Text</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="Learn More" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="cta_url"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>CTA URL</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="https://example.com" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="services"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Services/Products</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="Service1, Service2" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="target_audience"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Target Audience</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="Small businesses" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="budget"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Budget</FormLabel>
                        <FormControl>
                          <Input {...field} type="number" placeholder="1000" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="audience_demographics"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Audience Demographics</FormLabel>
                        <FormControl>
                          <Textarea {...field} rows={2} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="business_hours"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Business Hours</FormLabel>
                        <FormControl>
                          <BusinessHoursField
                            value={normalizeBusinessHoursForForm(field.value as RawBusinessHours)}
                            onChange={field.onChange}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="social_links"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contact & Social</FormLabel>
                        <div className="space-y-2">
                          {socialLinkFields.map(({ key, label }) => (
                            <div key={key} className="space-y-1">
                              <Label className="text-xs">{label}</Label>
                              <FormControl>
                                <Input
                                  value={field.value?.[key] || ''}
                                  onChange={(e) =>
                                    field.onChange({
                                      ...field.value,
                                      [key]: e.target.value,
                                    })
                                  }
                                />
                              </FormControl>
                            </div>
                          ))}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Status</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="draft">Draft</SelectItem>
                            <SelectItem value="pending_approval">Pending Approval</SelectItem>
                            <SelectItem value="approved">Approved</SelectItem>
                            <SelectItem value="rejected">Rejected</SelectItem>
                            <SelectItem value="paused">Paused</SelectItem>
                            <SelectItem value="expired">Expired</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {form.watch('status') === 'rejected' && (
                    <FormField
                      control={form.control}
                      name="rejection_reason"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Rejection Reason</FormLabel>
                          <FormControl>
                            <Textarea
                              {...field}
                              rows={2}
                              placeholder="Enter reason for rejection..."
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  {form.watch('status') !== selectedAd.status && (
                    <div className="space-y-3 rounded-md border p-3">
                      <label className="flex items-start gap-2 text-sm">
                        <Checkbox
                          checked={identityVerified}
                          onCheckedChange={(checked) => setIdentityVerified(checked === true)}
                          className="mt-0.5"
                        />
                        <span>
                          I&apos;ve verified this client&apos;s identity for this change.
                        </span>
                      </label>

                      {form.watch('status') === 'approved' && (
                        <label className="flex items-start gap-2 text-sm">
                          <Checkbox
                            checked={skipApprovalEmail}
                            onCheckedChange={(checked) => setSkipApprovalEmail(checked === true)}
                            className="mt-0.5"
                          />
                          <span>
                            Client already confirmed live on this chat — skip the approval email.
                            (The ad will still be published as normal.)
                          </span>
                        </label>
                      )}

                      {form.watch('status') === 'pending_approval' && (
                        <label className="flex items-start gap-2 text-sm">
                          <Checkbox
                            checked={notifyUpdateReady}
                            onCheckedChange={(checked) => setNotifyUpdateReady(checked === true)}
                            className="mt-0.5"
                          />
                          <span>
                            Let the client know this update is ready for their own review
                            and publish.
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {/* Gallery Images Section */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium flex items-center gap-2">
                      <Images className="w-4 h-4" />
                      Gallery Images
                    </Label>
                    {selectedAd && (
                      <ImageGallery
                        adId={selectedAd.id}
                        images={selectedAdImages as any}
                        onImagesChange={handleImagesChange as any}
                        maxImages={5}
                      />
                    )}
                  </div>

                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsEditDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit">Update Ad</Button>
                  </DialogFooter>
                </form>
              </Form>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={featureAdminDialogOpen}
          onOpenChange={(open) => {
            if (!open) {
              closeAdminFeatureDialog();
            }
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Set Featured Placement</DialogTitle>
              <DialogDescription>
                Promote this advertisement to the featured section. Featured placement activates
                immediately.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label className="text-sm font-medium">Ad</Label>
                <p className="text-sm font-medium">{adToAdminFeature?.title ?? 'N/A'}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-feature-days">Number of days</Label>
                <Input
                  id="admin-feature-days"
                  type="number"
                  min={1}
                  max={MAX_FEATURE_DAYS}
                  value={String(adminFeatureDays)}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setAdminFeatureDays(Number.isFinite(next) ? next : adminFeatureDays);
                  }}
                  disabled={adminFeatureLoading}
                />
                <p className="text-xs text-muted-foreground">
                  Maximum runtime is {MAX_FEATURE_DAYS} days per activation.
                </p>
              </div>
              {adminFeatureError && (
                <p className="text-sm text-destructive">{adminFeatureError}</p>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={closeAdminFeatureDialog}
                disabled={adminFeatureLoading}
              >
                Cancel
              </Button>
              <Button onClick={handleAdminFeatureSubmit} disabled={adminFeatureLoading}>
                {adminFeatureLoading ? 'Saving...' : 'Confirm Featured'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Advertisement</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this advertisement? This action cannot be undone.
                {selectedAd && (
                  <div className="mt-2 p-3 bg-muted rounded-md">
                    <p className="font-medium">{selectedAd.title}</p>
                    <p className="text-sm text-muted-foreground">
                      by {selectedAd.profiles?.first_name} {selectedAd.profiles?.last_name}
                    </p>
                  </div>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteAd} className="bg-red-600 hover:bg-red-700">
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={isBulkDeleteDialogOpen} onOpenChange={setIsBulkDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Selected Advertisements</AlertDialogTitle>
              <AlertDialogDescription>
                You are about to delete {selectedAdIds.length} ad
                {selectedAdIds.length === 1 ? '' : 's'}. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={bulkDeleteLoading}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleBulkDelete}
                disabled={bulkDeleteLoading}
                className="bg-red-600 hover:bg-red-700"
              >
                {bulkDeleteLoading ? 'Deleting...' : 'Delete Selected'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <RejectAdDialog
          open={rejectTarget !== null}
          complianceFlags={rejectTarget?.compliance_flags}
          onOpenChange={(open) => !open && setRejectTarget(null)}
          onConfirm={(reason) => {
            if (!rejectTarget) return;
            const adId = rejectTarget.id;
            setRejectTarget(null);
            setIsViewDialogOpen(false);
            void handleStatusChange(adId, 'rejected', reason);
          }}
        />
      </div>
    </DashboardLayout>
  );
};

export default AdManagement;



