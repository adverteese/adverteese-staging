'use client';

import Image from 'next/image';

/**
 * How it works: Provides the advertiser manage ads dashboard, including CRUD actions, publication
 * status visibility, and (new) featured placement purchasing. Supabase is queried client-side with
 * the authenticated session for data scoped to the current user.
 * How to run: Visit /ads/manage within the authenticated dashboard shell. Requires Supabase URL
 * and anon key configured in the environment.
 * Assumptions: Supabase row-level security restricts ads to their owners and payment edge
 * functions enforce final pricing. Featured pricing defaults come from system settings.
 * Limits: External payment gateways must be configured; without them the feature purchase button
 * is disabled. Listing relies on browser time for feature countdown display.
 */
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { parseFunctionError, useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SubscriptionBadge } from '@/components/ui/subscription-badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { AdStatusDashboard } from '@/components/ads/AdStatusDashboard';
import {
  type GalleryMedia,
  normalizeGalleryMedia,
} from '@/components/ads/ImageGallery';
import {
  Plus,
  Search,
  MoreVertical,
  Edit,
  Trash2,
  Eye,
  Play,
  Pause,
  BarChart3,
  Filter,
  Activity,
  Star,
} from 'lucide-react';
import { Link, useSearchParams } from '@/lib/navigation';
import { toast } from 'sonner';
import type { AdPlatformPublication, PublishingPlatform } from '@/types/adPublications';
import {
  MAX_FEATURE_DAYS,
  calculateFeaturePrice,
  clampFeatureDays,
  isFeatureActive,
  remainingFeatureDays,
} from '@/utils/featuredAds';
import { type PaymentGatewayFunction } from '@/utils/paymentGateway';
import { useCurrencyConverter } from '@/hooks/useCurrencyConverter';
import {
  deriveFeaturePricingBreakdown,
  type FeaturePricingBreakdown,
} from '@/utils/featurePricing';
import { loadLatestPlatformMetrics } from '@/utils/platformMetrics';
import type { AppProtectedAdsManagePageAdImage as AdImage, AppProtectedAdsManagePageAd as Ad, AppProtectedAdsManagePageFeatureNotificationSnapshot as FeatureNotificationSnapshot } from '@/types/pages/protected-ads';


const ADS_PER_PAGE = 4;

const PLATFORM_INTEGRATIONS: Record<
  PublishingPlatform,
  { functionName: string; friendlyName: string; requiresPlatformParam?: boolean }
> = {
  google_ads: {
    functionName: 'google-ads-integration',
    friendlyName: 'Google Ads',
  },
  facebook_ads: {
    functionName: 'facebook-ads-integration',
    friendlyName: 'Facebook',
    requiresPlatformParam: true,
  },
  instagram_ads: {
    functionName: 'facebook-ads-integration',
    friendlyName: 'Instagram',
    requiresPlatformParam: true,
  },
  tiktok_ads: {
    functionName: 'tiktok-ads-integration',
    friendlyName: 'TikTok',
  },
  youtube_ads: {
    functionName: 'youtube-ads-integration',
    friendlyName: 'YouTube',
  },
};

const SUPPORTED_PLATFORM_SET = new Set<PublishingPlatform>(
  Object.keys(PLATFORM_INTEGRATIONS) as PublishingPlatform[],
);

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const extractPlatformConfigSnapshot = (
  publication: AdPlatformPublication | undefined,
): Record<string, unknown> | null => {
  const metadata = asRecord(publication?.metadata);
  if (!metadata) return null;
  const snapshot = asRecord(metadata.platform_config_snapshot);
  if (snapshot) return snapshot;
  const legacy = asRecord(metadata.platform_config);
  if (legacy) return legacy;
  return null;
};

const extractSelectedConnectionId = (
  publication: AdPlatformPublication | undefined,
): string | null => {
  const metadata = asRecord(publication?.metadata);
  if (!metadata) return null;
  if (typeof metadata.selected_connection_id === 'string' && metadata.selected_connection_id.trim()) {
    return metadata.selected_connection_id.trim();
  }
  const preflight = asRecord(metadata.preflight_snapshot);
  if (preflight && typeof preflight.selected_connection_id === 'string' && preflight.selected_connection_id.trim()) {
    return preflight.selected_connection_id.trim();
  }
  return null;
};

const parseNumeric = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};

const formatBlockingIssueMessage = (
  issue: {
    platform: PublishingPlatform;
    message: string;
    field?: string;
    details?: Record<string, unknown>;
  } | undefined,
): string => {
  if (!issue) {
    return 'Publishing requirements were not met for one or more platforms.';
  }
  const field = issue.field ? ` (${issue.field})` : '';
  const details = asRecord(issue.details) ?? {};
  const missingFields = Array.isArray(details.missingFields)
    ? details.missingFields.filter((entry): entry is string =>
      typeof entry === 'string' && entry.trim().length > 0
    )
    : [];
  const requiredAmount = parseNumeric(details.requiredAmount);
  const availableAmount = parseNumeric(details.availableAmount);
  const currency = typeof details.currency === 'string' && details.currency.trim().length > 0
    ? details.currency
    : 'USD';

  if (missingFields.length > 0) {
    return `${issue.platform}${field}: ${issue.message} Missing fields: ${
      missingFields.join(', ')
    }.`;
  }

  if (requiredAmount !== undefined && availableAmount !== undefined) {
    const money = new Intl.NumberFormat('en-US', { style: 'currency', currency });
    return `${issue.platform}${field}: ${issue.message} Required ${money.format(requiredAmount)}, available ${money.format(availableAmount)}.`;
  }

  return `${issue.platform}${field}: ${issue.message}`;
};

const ManageAds = () => {
  const { user, userProfile } = useAuth();
  const [searchParams] = useSearchParams();
  const { canEditAds, getReadOnlyReason, subscriptionStatus } = useSubscriptionStatus();
  const isAdminUser = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive || isAdminUser,
  });
  const { settings: systemSettings } = useSystemSettings();
  const {
    rates,
    loading: conversionLoading,
    formatCurrency: formatCurrencyDisplay,
  } = useCurrencyConverter();
  const isReadOnly = !canEditAds();
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [adToDelete, setAdToDelete] = useState<Ad | null>(null);
  const [selectedAdForStatus, setSelectedAdForStatus] = useState<Ad | null>(null);
  const [publicationsData, setPublicationsData] = useState<AdPlatformPublication[]>([]);
  const [pauseResumeLoading, setPauseResumeLoading] = useState<Record<string, boolean>>({});
  const [retryLoading, setRetryLoading] = useState(false);
  const [missingRetryConfigPlatforms, setMissingRetryConfigPlatforms] = useState<
    PublishingPlatform[]
  >([]);
  const [publicationStatsByAd, setPublicationStatsByAd] = useState<
    Record<string, { total: number; published: number; failed: number; processing: number }>
  >({});
  const [featureDialogOpen, setFeatureDialogOpen] = useState(false);
  const [adToFeature, setAdToFeature] = useState<Ad | null>(null);
  const [featureDays, setFeatureDays] = useState<number>(3);
  const [featureProcessing, setFeatureProcessing] = useState(false);
  const [featureError, setFeatureError] = useState<string | null>(null);
  const featureNotificationsRef = useRef<FeatureNotificationSnapshot>({});
  const featureNotificationsInitializedRef = useRef(false);
  const autoOpenedStatusAdRef = useRef<string | null>(null);

  const featuredDailyFee = systemSettings?.featuredAdDailyFee ?? 0;
  const systemCurrency = 'USD';
  const featurePaymentCurrency = 'USD';
  const stripeEnabled = systemSettings?.stripeEnabled ?? false;
  const featureGatewaysAvailable = stripeEnabled;
  const clampedFeatureDays = useMemo(() => clampFeatureDays(featureDays), [featureDays]);
  const normalizedDailyFee = useMemo(() => {
    if (!Number.isFinite(featuredDailyFee) || featuredDailyFee <= 0) {
      if (Number.isFinite(featuredDailyFee) && featuredDailyFee < 0) {
        console.warn('Featured ad daily fee is negative; defaulting to zero for pricing.');
      }
      return 0;
    }
    return featuredDailyFee;
  }, [featuredDailyFee]);

  const baseFeatureTotal = useMemo(() => {
    try {
      return calculateFeaturePrice(normalizedDailyFee, clampedFeatureDays || 0);
    } catch (error) {
      console.error('Failed to calculate base featured pricing', error);
      return 0;
    }
  }, [normalizedDailyFee, clampedFeatureDays]);

  const featurePricing = useMemo<FeaturePricingBreakdown>(
    () =>
      deriveFeaturePricingBreakdown({
        dailyFeeBase: normalizedDailyFee,
        totalBase: baseFeatureTotal,
        systemCurrency,
        preferredCurrency: featurePaymentCurrency,
        rates,
        conversionLoading,
      }),
    [
      baseFeatureTotal,
      conversionLoading,
      featurePaymentCurrency,
      normalizedDailyFee,
      rates,
      systemCurrency,
    ],
  );
  const featureConversionReady = true;

  const displayCurrency = featurePricing.currency || featurePricing.baseCurrency || systemCurrency;
  const formattedDailyFee = useMemo(
    () => formatCurrencyDisplay(featurePricing.daily || 0, displayCurrency),
    [displayCurrency, featurePricing.daily, formatCurrencyDisplay],
  );
  const formattedFeaturePrice = useMemo(
    () => formatCurrencyDisplay(featurePricing.total || 0, displayCurrency),
    [displayCurrency, featurePricing.total, formatCurrencyDisplay],
  );

  const sanitizedFeatureDays = useMemo(() => (clampedFeatureDays > 0 ? clampedFeatureDays : 0), [
    clampedFeatureDays,
  ]);
  const featurePurchaseDisabled =
    isReadOnly ||
    !featureGatewaysAvailable ||
    normalizedDailyFee <= 0 ||
    sanitizedFeatureDays === 0 ||
    !systemSettings ||
    !featureConversionReady;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    if (!featureNotificationsInitializedRef.current) {
      const initialSnapshot: FeatureNotificationSnapshot = {};
      ads.forEach((ad) => {
        const active = isFeatureActive(ad.featured_until);
        const status = ad.featured_payment_status ?? null;
        initialSnapshot[ad.id] = {
          active,
          status,
          notified: active || status === 'completed',
        };
      });
      featureNotificationsRef.current = initialSnapshot;
      if (ads.length > 0) {
        featureNotificationsInitializedRef.current = true;
      }
      return;
    }

    if (ads.length === 0) {
      featureNotificationsRef.current = {};
      featureNotificationsInitializedRef.current = false;
      return;
    }

    const nextSnapshot: FeatureNotificationSnapshot = {};
    ads.forEach((ad) => {
      const previous = featureNotificationsRef.current[ad.id];
      const currentlyActive = isFeatureActive(ad.featured_until);
      const currentStatus = ad.featured_payment_status ?? null;
      const paidNow = previous?.status !== 'completed' && currentStatus === 'completed';
      const activatedNow = !previous?.active && currentlyActive;
      const alreadyNotified = previous?.notified ?? false;

      if (!alreadyNotified && (paidNow || activatedNow)) {
        const adTitle = ad.title ? `"${ad.title}"` : 'The ad';
        const message = activatedNow
          ? `${adTitle} is now featured and will appear at the top of public listings.`
          : `${adTitle} featured placement payment completed successfully.`;
        toast.success(message);
      }

      nextSnapshot[ad.id] = {
        active: currentlyActive,
        status: currentStatus,
        notified: alreadyNotified || paidNow || activatedNow,
      };
    });

    featureNotificationsRef.current = nextSnapshot;
  }, [ads]);

  const fetchAds = useCallback(
    async (searchTerm = '') => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        let query = (supabase.from('ads') as any)
          .select(
            `
          *,
          ad_images (
            id,
            image_url,
            display_order,
            is_primary,
            media_type,
            bucket,
            mime_type,
            file_size
          )
        `,
          )
          .eq('user_id', user.id);

        if (searchTerm) {
          query = query.or(`title.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`);
        }

        const { data, error } = await query.order('created_at', {
          ascending: false,
        });

        if (error) throw error;
        const sanitized = (data || []).map((raw: any) => {
          const normalized = normalizeGalleryMedia(raw.ad_images ?? []);
          const primaryVideo =
            normalized.find((item) => item.type === 'video' && item.is_primary) ??
            normalized.find((item) => item.type === 'video');
          const primaryImage =
            normalized.find((item) => item.type === 'image' && item.is_primary) ??
            normalized.find((item) => item.type === 'image');
          return {
            ...raw,
            ad_images: normalized,
            video_url: raw.video_url ?? primaryVideo?.url ?? null,
            image_url: raw.image_url ?? primaryImage?.url ?? primaryVideo?.url ?? null,
          };
        }) as Ad[];
        setAds(sanitized);

        const adIds = sanitized.map((ad) => ad.id).filter(Boolean);
        if (adIds.length === 0) {
          setPublicationStatsByAd({});
          return;
        }

        try {
          const { data: publicationRows, error: publicationStatsError } = await (
            supabase.from('ad_platform_publications') as any
          )
            .select('ad_id, status')
            .in('ad_id', adIds);

          if (publicationStatsError) throw publicationStatsError;

          const typedPublicationRows = (publicationRows ?? []) as Array<{
            ad_id: string;
            status: string;
          }>;
          const nextStats: Record<
            string,
            { total: number; published: number; failed: number; processing: number }
          > = typedPublicationRows.reduce((acc, row) => {
            if (!acc[row.ad_id]) {
              acc[row.ad_id] = { total: 0, published: 0, failed: 0, processing: 0 };
            }
            acc[row.ad_id].total += 1;
            if (row.status === 'published') {
              acc[row.ad_id].published += 1;
            } else if (row.status === 'failed') {
              acc[row.ad_id].failed += 1;
            } else if (row.status === 'pending' || row.status === 'publishing') {
              acc[row.ad_id].processing += 1;
            }
            return acc;
          }, {} as Record<string, { total: number; published: number; failed: number; processing: number }>);

          setPublicationStatsByAd(nextStats);
        } catch (publicationStatsError) {
          console.error('Error fetching publication stats:', publicationStatsError);
          setPublicationStatsByAd({});
        }
      } catch (error) {
        console.error('Error fetching ads:', error);
        toast.error('Failed to fetch ads');
      } finally {
        setLoading(false);
      }
    },
    [user],
  );

  useEffect(() => {
    fetchAds(searchTerm);
  }, [user, searchTerm, fetchAds]);

  const fetchPublications = async (adId: string): Promise<AdPlatformPublication[]> => {
    try {
      const { data, error } = await (supabase.from('ad_platform_publications') as any)
        .select('*')
        .eq('ad_id', adId);

      if (error) throw error;

      const publications = (data as AdPlatformPublication[]) || [];
      const publicationIds = publications.map((pub) => pub.id).filter(Boolean);

      if (publicationIds.length === 0) {
        return publications;
      }

      try {
        const metricsMap = await loadLatestPlatformMetrics(supabase as any, publicationIds);
        return publications.map((pub) => ({
          ...pub,
          latestMetrics: metricsMap.get(pub.id) ?? null,
        }));
      } catch (metricsError) {
        console.error('Error fetching latest platform metrics:', metricsError);
        return publications;
      }
    } catch (error) {
      console.error('Error fetching publications:', error);
      return [];
    }
  };

  const handleDeleteAd = async () => {
    if (!adToDelete) return;

    if (isReadOnly) {
      toast.error(getReadOnlyReason() || 'You cannot delete ads at this time');
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('delete-ad', {
        body: { adId: adToDelete.id },
      });

      if (error) {
        const message = await parseFunctionError(error, 'Failed to delete ad');
        throw new Error(message);
      }

      if (data?.error) {
        throw new Error(data.error as string);
      }

      setAds(ads.filter((ad) => ad.id !== adToDelete.id));
      toast.success('Ad deleted successfully');
    } catch (error) {
      console.error('Error deleting ad:', error);
      const message = error instanceof Error ? error.message : 'Failed to delete ad';
      toast.error(message);
    } finally {
      setDeleteDialogOpen(false);
      setAdToDelete(null);
    }
  };

  const handleStatusChange = async (
    adId: string,
    newStatus: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'paused' | 'expired',
  ) => {
    if (isReadOnly) {
      toast.error(getReadOnlyReason() || 'You cannot edit ads at this time');
      return;
    }

    if (newStatus === 'pending_approval' && !isAdminUser && !subscriptionStatus.isActive) {
      toast.error('Activate your subscription to submit ads for approval.');
      return;
    }

    try {
      if (newStatus === 'pending_approval' && !isAdminUser) {
        const { error } = await supabase.rpc('submit_ad_for_approval', { p_ad_id: adId });

        if (error) throw error;

        setAds((currentAds) =>
          currentAds.map((ad) =>
            ad.id === adId ? { ...ad, status: 'pending_approval' } : ad,
          ),
        );
        toast.success('Ad submitted for approval');
        return;
      }

      const { error } = await (supabase.from('ads') as any)
        .update({ status: newStatus })
        .eq('id', adId);

      if (error) throw error;

      setAds((currentAds) =>
        currentAds.map((ad) => (ad.id === adId ? { ...ad, status: newStatus } : ad)),
      );
      toast.success('Ad status updated');
    } catch (error) {
      console.error('Error updating ad status:', error);
      const message = await parseFunctionError(error, 'Failed to update ad status');
      toast.error(message);
    }
  };

  const handleShowPublications = async (ad: Ad) => {
    setPauseResumeLoading({});
    setMissingRetryConfigPlatforms([]);
    const publications = await fetchPublications(ad.id);
    setPublicationsData(publications);
    setSelectedAdForStatus(ad);
  };

  useEffect(() => {
    const statusAdId = searchParams.get('statusAd');
    if (!statusAdId || loading) return;
    if (autoOpenedStatusAdRef.current === statusAdId) return;

    const matchingAd = ads.find((entry) => entry.id === statusAdId);
    if (!matchingAd) return;

    autoOpenedStatusAdRef.current = statusAdId;
    void handleShowPublications(matchingAd);
  }, [ads, handleShowPublications, loading, searchParams]);

  const handlePauseResume = async (
    publication: AdPlatformPublication,
    action: 'pause' | 'resume',
  ) => {
    if (!selectedAdForStatus) {
      toast.error('Select an ad before managing publications');
      return;
    }

    if (isReadOnly) {
      toast.error(getReadOnlyReason() || 'You cannot modify publications at this time');
      return;
    }

    const campaignId = publication.platform_campaign_id;
    if (!campaignId) {
      toast.error('Campaign reference not available yet. Refresh and try again once publishing finishes.');
      return;
    }

    const integration = PLATFORM_INTEGRATIONS[publication.platform];
    if (!integration) {
      toast.error('This platform does not support remote pause/resume yet.');
      return;
    }

    if (pauseResumeLoading[publication.id]) {
      return;
    }

    setPauseResumeLoading((prev) => ({ ...prev, [publication.id]: true }));

    const payload: Record<string, unknown> = {
      action: action === 'pause' ? 'pause_campaign' : 'resume_campaign',
      adId: selectedAdForStatus.id,
      campaignId,
      credentialMode: publishingBillingMode,
    };
    const selectedConnectionId = extractSelectedConnectionId(publication);
    if (selectedConnectionId) {
      payload.platformConnectionId = selectedConnectionId;
    }

    if (integration.requiresPlatformParam) {
      payload.platform = publication.platform;
    }

    const friendlyAction =
      action === 'pause' ? 'pause' : 'resume';

    try {
      const { data, error } = await supabase.functions.invoke<{
        success: boolean;
        error?: string;
      }>(integration.functionName, {
        body: payload,
      });

      if (error) {
        const message = await parseFunctionError(
          error,
          `Failed to ${friendlyAction} ${integration.friendlyName} campaign`,
        );
        throw new Error(message);
      }

      if (!data?.success) {
        const message =
          data?.error || `Failed to ${friendlyAction} ${integration.friendlyName} campaign`;
        throw new Error(message);
      }

      const updatedPublications = await fetchPublications(selectedAdForStatus.id);
      setPublicationsData(updatedPublications);

      toast.success(
        `${integration.friendlyName} campaign ${
          action === 'pause' ? 'paused' : 'resumed'
        } successfully`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : `Failed to ${friendlyAction} ${integration.friendlyName} campaign`;
      toast.error(message);
    } finally {
      setPauseResumeLoading((prev) => {
        const next = { ...prev };
        delete next[publication.id];
        return next;
      });
    }
  };

  const handleRefreshPublications = async () => {
    if (selectedAdForStatus) {
      const publications = await fetchPublications(selectedAdForStatus.id);
      setPublicationsData(publications);
    }
  };

  const unattemptedPlatforms = useMemo<PublishingPlatform[]>(() => {
    if (!selectedAdForStatus) return [];
    const selectedPlatforms = (selectedAdForStatus.publishing_platforms ?? []).filter(
      (platform): platform is PublishingPlatform =>
        typeof platform === 'string' && SUPPORTED_PLATFORM_SET.has(platform as PublishingPlatform),
    );
    const attempted = new Set(publicationsData.map((publication) => publication.platform));
    return selectedPlatforms.filter((platform) => !attempted.has(platform));
  }, [publicationsData, selectedAdForStatus]);

  const retrySelectedPlatforms = useCallback(
    async (platforms: PublishingPlatform[]) => {
      if (!selectedAdForStatus || platforms.length === 0) return;

      const uniquePlatforms = Array.from(new Set(platforms)).filter((platform) =>
        SUPPORTED_PLATFORM_SET.has(platform)
      );
      if (uniquePlatforms.length === 0) return;

      const publicationByPlatform = new Map(
        publicationsData.map((publication) => [publication.platform, publication]),
      );

      const platformConfigs: Record<string, Record<string, unknown>> = {};
      const platformConnectionIds: Record<string, string> = {};
      setMissingRetryConfigPlatforms([]);

      uniquePlatforms.forEach((platform) => {
        const publication = publicationByPlatform.get(platform);
        const configSnapshot = extractPlatformConfigSnapshot(publication);
        if (configSnapshot && Object.keys(configSnapshot).length > 0) {
          platformConfigs[platform] = configSnapshot;
        }

        const connectionId = extractSelectedConnectionId(publication);
        if (connectionId) {
          platformConnectionIds[platform] = connectionId;
        }
      });

      setRetryLoading(true);
      try {
        const preflightBody: Record<string, unknown> = {
          adId: selectedAdForStatus.id,
          platforms: uniquePlatforms,
          persistBlockingIssues: true,
          requestContext: 'ads_manage_retry',
        };
        if (Object.keys(platformConfigs).length > 0) {
          preflightBody.platformConfigs = platformConfigs;
        }
        if (Object.keys(platformConnectionIds).length > 0) {
          preflightBody.platformConnectionIds = platformConnectionIds;
        }

        const { data: preflightData, error: preflightError } = await supabase.functions.invoke<{
          success: boolean;
          blockingIssues?: Array<{
            platform: PublishingPlatform;
            message: string;
            field?: string;
            details?: Record<string, unknown>;
          }>;
        }>('platform-publish-preflight', { body: preflightBody });

        if (preflightError) {
          throw new Error(preflightError.message || 'Retry preflight failed');
        }

        if (!preflightData?.success) {
          const firstIssue = preflightData?.blockingIssues?.[0];
          throw new Error(formatBlockingIssueMessage(firstIssue));
        }

        const publishBody: Record<string, unknown> = {
          adId: selectedAdForStatus.id,
          platforms: uniquePlatforms,
        };
        if (Object.keys(platformConfigs).length > 0) {
          publishBody.platformConfigs = platformConfigs;
        }
        if (Object.keys(platformConnectionIds).length > 0) {
          publishBody.platformConnectionIds = platformConnectionIds;
        }

        const { error: publishError } = await supabase.functions.invoke('publish-to-platforms', {
          body: publishBody,
        });
        if (publishError) {
          throw new Error(publishError.message || 'Failed to queue retry publish');
        }

        toast.success('Retry publishing started.');
        await handleRefreshPublications();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Retry publish failed';
        toast.error(message);
      } finally {
        setRetryLoading(false);
      }
    },
    [handleRefreshPublications, publicationsData, selectedAdForStatus],
  );

  const handleRetryFailedAndNotStarted = useCallback(async () => {
    const failedPlatforms = publicationsData
      .filter((publication) => publication.status === 'failed')
      .map((publication) => publication.platform);
    await retrySelectedPlatforms([...failedPlatforms, ...unattemptedPlatforms]);
  }, [publicationsData, retrySelectedPlatforms, unattemptedPlatforms]);

  const handleRetryPlatform = useCallback(
    async (platform: PublishingPlatform) => {
      await retrySelectedPlatforms([platform]);
    },
    [retrySelectedPlatforms],
  );

  const openFeatureDialog = (ad: Ad) => {
    setAdToFeature(ad);
    const defaultDays = clampFeatureDays(ad.featured_days ?? 3) || 3;
    setFeatureDays(defaultDays);
    setFeatureError(null);
    setFeatureDialogOpen(true);
  };

  const closeFeatureDialog = () => {
    setFeatureDialogOpen(false);
    setAdToFeature(null);
    setFeatureError(null);
    setFeatureDays(3);
  };

  const handleFeaturePurchase = async () => {
    if (featurePurchaseDisabled) {
      setFeatureError('Featured payments are unavailable. Please contact support.');
      return;
    }

    const targetAd = adToFeature;
    if (!targetAd) {
      setFeatureError('Select an ad to feature.');
      return;
    }

    const sanitizedDays = sanitizedFeatureDays;
    if (sanitizedDays === 0) {
      setFeatureError('Choose at least one day to feature your ad.');
      return;
    }

    try {
      setFeatureProcessing(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        throw new Error('You must be signed in to purchase featured placement.');
      }

      const functionName: PaymentGatewayFunction = 'create-stripe-payment';

      const { data, error } = await supabase.functions.invoke(functionName, {
        body: {
          paymentType: 'featured_ad',
          adId: targetAd.id,
          days: sanitizedDays,
          currency: featurePaymentCurrency,
        },
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (error) {
        throw error;
      }

      if (data?.url) {
        window.open(data.url as string, '_blank', 'noopener');
      }

      toast.success(
        'Checkout opened in a new tab. Complete the payment to activate featured placement.',
      );
      closeFeatureDialog();
    } catch (error) {
      console.error('Error initiating featured payment:', error);
      const message = error instanceof Error ? error.message : 'Unable to start featured payment';
      setFeatureError(message);
      toast.error(message);
    } finally {
      setFeatureProcessing(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      case 'pending_approval':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300';
      case 'rejected':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300';
      case 'draft':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
      case 'paused':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300';
      case 'expired':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    }
  };

  const filteredAds = useMemo(
    () => ads.filter((ad) => statusFilter === 'all' || ad.status === statusFilter),
    [ads, statusFilter],
  );
  const totalPages = Math.max(1, Math.ceil(filteredAds.length / ADS_PER_PAGE));
  const paginatedAds = useMemo(() => {
    const start = (currentPage - 1) * ADS_PER_PAGE;
    return filteredAds.slice(start, start + ADS_PER_PAGE);
  }, [currentPage, filteredAds]);
  const showingStart = filteredAds.length === 0 ? 0 : (currentPage - 1) * ADS_PER_PAGE + 1;
  const showingEnd = Math.min(filteredAds.length, currentPage * ADS_PER_PAGE);

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const handlePageChange = useCallback(
    (page: number) => {
      const safePage = Math.min(Math.max(page, 1), totalPages);
      setCurrentPage(safePage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [totalPages],
  );

  if (loading) {
    return (
      <DashboardLayout title="Manage Ads">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Manage Ads"
      subtitle="View and manage all your advertisements"
      actions={
        <Button asChild>
          <Link to="/ads/create">
            <Plus className="w-4 h-4 mr-2" />
            Create New Ad
          </Link>
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Filters */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                <Input
                  placeholder="Search ads..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex gap-2">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-40">
                    <Filter className="w-4 h-4 mr-2" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="pending_approval">Pending</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Ads List */}
        {filteredAds.length > 0 ? (
          <>
            <div className="grid gap-4">
              {paginatedAds.map((ad) => {
                const featuredActive = isFeatureActive(ad.featured_until ?? null);
                const daysRemaining = remainingFeatureDays(ad.featured_until ?? null);
                const mediaItems = ad.ad_images ?? [];
                const primaryMedia =
                  mediaItems.find((img) => img.is_primary) ?? mediaItems[0];
                const primarySrc = primaryMedia?.url ?? primaryMedia?.image_url ?? '';
                const isVideoUrl = (candidate: string | null | undefined) => {
                  if (!candidate) return false;
                  try {
                    const parsed = new URL(candidate);
                    return /\.(mp4|webm)$/iu.test(parsed.pathname);
                  } catch {
                    return /\.(mp4|webm)(?:$|\?)/iu.test(candidate);
                  }
                };
                const fallbackSrc = ad.image_url ?? ad.video_url ?? '';
                const fallbackIsVideo =
                  Boolean(ad.video_url && fallbackSrc === ad.video_url) || isVideoUrl(fallbackSrc);
                const primaryIsVideo =
                  primaryMedia != null
                    ? primaryMedia.type === 'video' || primaryMedia.bucket === 'ad-videos'
                    : fallbackIsVideo;
                const hasExtraMedia = mediaItems.length > 1;
                const publicationStats = publicationStatsByAd[ad.id];
                const attemptedPlatformsCount = publicationStats?.total ?? 0;
                const selectedPlatformsCount = ad.publishing_platforms?.length ?? 0;
                const showStatusButton = attemptedPlatformsCount > 0 || selectedPlatformsCount > 0;
                return (
                  <Card key={ad.id} className="hover:shadow-lg transition-shadow">
                    <CardContent className="p-6">
                      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                        {/* Ad Media */}
                        {primarySrc ? (
                          <div className="w-full lg:w-24 h-24 rounded-lg overflow-hidden bg-muted flex-shrink-0 relative">
                            {primaryIsVideo ? (
                              <video
                                src={primarySrc}
                                controls
                                playsInline
                                preload="metadata"
                                crossOrigin="anonymous"
                                className="w-full h-full object-cover"
                                onClick={(event) => event.stopPropagation()}
                              />
                            ) : (
                              <Image unoptimized width={1200} height={800}
                                src={primarySrc}
                                alt={ad.title}
                                className="w-full h-full object-cover"
                              />
                            )}
                            {featuredActive && (
                              <Badge className="absolute left-2 top-2 z-10 bg-primary text-primary-foreground shadow-md shadow-primary/30 flex items-center gap-1">
                                <Star className="w-3 h-3" />
                                Featured
                              </Badge>
                            )}
                            {primaryIsVideo && (
                              <Badge className="absolute left-2 bottom-2 z-10 bg-black/70 text-white shadow-md flex items-center gap-1 px-2 py-0.5">
                                <Play className="w-3 h-3" />
                                Video
                              </Badge>
                            )}
                            {hasExtraMedia && (
                              <div className="absolute top-1 right-1 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded">
                                +{mediaItems.length - 1}
                              </div>
                            )}
                          </div>
                        ) : fallbackSrc ? (
                          <div className="w-full lg:w-24 h-24 rounded-lg overflow-hidden bg-muted flex-shrink-0 relative">
                            {fallbackIsVideo ? (
                              <video
                                src={fallbackSrc}
                                controls
                                playsInline
                                preload="metadata"
                                crossOrigin="anonymous"
                                className="w-full h-full object-cover"
                                onClick={(event) => event.stopPropagation()}
                              />
                            ) : (
                              <Image unoptimized width={1200} height={800}
                                src={fallbackSrc}
                                alt={ad.title}
                                className="w-full h-full object-cover"
                              />
                            )}
                            {featuredActive && (
                              <Badge className="absolute left-2 top-2 z-10 bg-primary text-primary-foreground shadow-md shadow-primary/30 flex items-center gap-1">
                                <Star className="w-3 h-3" />
                                Featured
                              </Badge>
                            )}
                            {fallbackIsVideo && (
                              <Badge className="absolute left-2 bottom-2 z-10 bg-black/70 text-white shadow-md flex items-center gap-1 px-2 py-0.5">
                                <Play className="w-3 h-3" />
                                Video
                              </Badge>
                            )}
                          </div>
                        ) : null}

                      {/* Ad Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-lg truncate">{ad.title}</h3>
                          <p className="text-muted-foreground text-sm line-clamp-2 mt-1">
                            {ad.description}
                          </p>
                          <div className="flex items-center gap-4 mt-3 text-sm text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Eye className="w-4 h-4" />
                              <span>{ad.views_count} views</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <BarChart3 className="w-4 h-4" />
                              <span>{ad.clicks_count} clicks</span>
                            </div>
                            <span>Created {new Date(ad.created_at).toLocaleDateString()}</span>
                          </div>
                          {ad.featured_until && (
                            <p className="text-xs mt-2">
                              {featuredActive ? (
                                <span className="text-amber-600 dark:text-amber-400">
                                  Featured until {new Date(ad.featured_until).toLocaleString()} (
                                  {daysRemaining} day{daysRemaining === 1 ? '' : 's'} left)
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  Featured placement expired on{' '}
                                  {new Date(ad.featured_until).toLocaleString()}
                                </span>
                              )}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex gap-2 flex-wrap justify-end">
                            {featuredActive && (
                              <Badge className="bg-amber-500 text-white hover:bg-amber-600">
                                <Star className="w-3 h-3 mr-1" />
                                Featured
                              </Badge>
                            )}
                            <Badge className={getStatusColor(ad.status)}>
                              {ad.status.replace('_', ' ')}
                            </Badge>
                            <SubscriptionBadge
                              isActive={subscriptionStatus.isActive}
                              planTier={subscriptionStatus.plan?.tier}
                              planName={subscriptionStatus.plan?.name}
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            {showStatusButton && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleShowPublications(ad)}
                              >
                                <Activity className="w-3 h-3 mr-1" />
                                {attemptedPlatformsCount > 0
                                  ? `${publicationStats?.published ?? 0}/${attemptedPlatformsCount} Published`
                                  : `Selected ${selectedPlatformsCount}`}
                              </Button>
                            )}

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm">
                                  <MoreVertical className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link to={`/ads/${ad.unique_slug}`} target="_blank">
                                    <Eye className="w-4 h-4 mr-2" />
                                    View Ad
                                  </Link>
                                </DropdownMenuItem>
                                {!isReadOnly && (
                                  <>
                                    <DropdownMenuItem asChild>
                                      <Link to={`/ads/edit/${ad.id}`}>
                                        <Edit className="w-4 h-4 mr-2" />
                                        Edit
                                      </Link>
                                    </DropdownMenuItem>
                                    {ad.status === 'approved' && featureGatewaysAvailable && featuredDailyFee > 0 && (
                                      <DropdownMenuItem onClick={() => openFeatureDialog(ad)}>
                                        <Star className="w-4 h-4 mr-2" />
                                        {featuredActive ? 'Extend Featured Placement' : 'Feature Ad'}
                                      </DropdownMenuItem>
                                    )}
                                    {ad.status === 'draft' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleStatusChange(ad.id, 'pending_approval')
                                        }
                                      >
                                        <Play className="w-4 h-4 mr-2" />
                                        Submit for Approval
                                      </DropdownMenuItem>
                                    )}
                                    {ad.status === 'approved' && (
                                      <DropdownMenuItem
                                        onClick={() => handleStatusChange(ad.id, 'paused')}
                                      >
                                        <Pause className="w-4 h-4 mr-2" />
                                        Pause Ad
                                      </DropdownMenuItem>
                                    )}
                                    {ad.status === 'paused' && (
                                      <DropdownMenuItem
                                        onClick={() => handleStatusChange(ad.id, 'approved')}
                                      >
                                        <Play className="w-4 h-4 mr-2" />
                                        Resume Ad
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setAdToDelete(ad);
                                        setDeleteDialogOpen(true);
                                      }}
                                      className="text-destructive"
                                    >
                                      <Trash2 className="w-4 h-4 mr-2" />
                                      Delete
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
            </div>

            {totalPages > 1 && (
              <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  Showing {showingStart}-{showingEnd} of {filteredAds.length} ads
                </p>
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        onClick={() => currentPage > 1 && handlePageChange(currentPage - 1)}
                        className={
                          currentPage <= 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'
                        }
                      />
                    </PaginationItem>

                    {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => {
                      if (
                        page === 1 ||
                        page === totalPages ||
                        (page >= currentPage - 1 && page <= currentPage + 1)
                      ) {
                        return (
                          <PaginationItem key={page}>
                            <PaginationLink
                              onClick={() => handlePageChange(page)}
                              isActive={currentPage === page}
                              className="cursor-pointer"
                            >
                              {page}
                            </PaginationLink>
                          </PaginationItem>
                        );
                      }

                      if (page === currentPage - 2 || page === currentPage + 2) {
                        return (
                          <PaginationItem key={page}>
                            <PaginationEllipsis />
                          </PaginationItem>
                        );
                      }

                      return null;
                    })}

                    <PaginationItem>
                      <PaginationNext
                        onClick={() =>
                          currentPage < totalPages && handlePageChange(currentPage + 1)
                        }
                        className={
                          currentPage >= totalPages
                            ? 'pointer-events-none opacity-50'
                            : 'cursor-pointer'
                        }
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </>
        ) : (
          <Card>
            <CardContent className="text-center py-12">
              <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                <BarChart3 className="w-8 h-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold mb-2">No ads found</h3>
              <p className="text-muted-foreground mb-6">
                {searchTerm || statusFilter !== 'all'
                  ? 'No ads match your current filters'
                  : "You haven't created any ads yet"}
              </p>
              {!searchTerm && statusFilter === 'all' && (
                <Button asChild>
                  <Link to="/ads/create">
                    <Plus className="w-4 h-4 mr-2" />
                    Create Your First Ad
                  </Link>
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Publishing Status Dialog */}
      <Dialog open={!!selectedAdForStatus} onOpenChange={() => setSelectedAdForStatus(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Publishing Status</DialogTitle>
            <DialogDescription>
              Monitor and manage your ad across different platforms
            </DialogDescription>
          </DialogHeader>

          {selectedAdForStatus && (
            <div className="space-y-3">
              <AdStatusDashboard
                adTitle={selectedAdForStatus.title}
                publications={publicationsData}
                unattemptedPlatforms={unattemptedPlatforms}
                isReadOnly={isReadOnly}
                onPauseResume={handlePauseResume}
                onRetryPlatform={handleRetryPlatform}
                onRetryFailedAndNotStarted={handleRetryFailedAndNotStarted}
                onRefresh={handleRefreshPublications}
                pauseResumeLoading={pauseResumeLoading}
                retryLoading={retryLoading}
              />
              {missingRetryConfigPlatforms.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  Missing saved platform config for{' '}
                  {missingRetryConfigPlatforms.map((platform) => platform.replace('_', ' ')).join(', ')}.
                  {' '}Open{' '}
                  <Link
                    to={`/ads/edit/${selectedAdForStatus.id}`}
                    className="font-medium underline"
                  >
                    Ad Editor
                  </Link>
                  {' '}to update targeting and retry.
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Feature Ad Dialog */}
      <Dialog open={featureDialogOpen} onOpenChange={(open) => (!open ? closeFeatureDialog() : null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Feature this Ad</DialogTitle>
            <DialogDescription>
              Promote {adToFeature?.title ? `"${adToFeature.title}"` : 'your ad'} to the top of the
              public listings by purchasing featured placement.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="feature-days">Number of days</Label>
              <Input
                id="feature-days"
                type="number"
                min={1}
                max={MAX_FEATURE_DAYS}
                value={String(featureDays)}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  setFeatureDays(Number.isFinite(parsed) ? parsed : featureDays);
                }}
                disabled={featureProcessing}
              />
              <p className="text-xs text-muted-foreground">
                Daily fee: {formattedDailyFee} ({displayCurrency}). Maximum run is {MAX_FEATURE_DAYS} days per
                purchase.
              </p>
            </div>

            <div className="rounded-lg border p-3 bg-muted/40 text-sm">
              <p>
                Total due now:{' '}
                <span className="font-semibold">
                  {formattedFeaturePrice} ({displayCurrency})
                </span>
              </p>
              {adToFeature?.featured_until && (
                <p className="text-xs text-muted-foreground mt-1">
                  Current featured expiry:{' '}
                  {new Date(adToFeature.featured_until).toLocaleString()}
                </p>
              )}
            </div>

            {featurePricing.notice && (
              <p className="text-xs text-amber-600" role="status">
                {featurePricing.notice}
              </p>
            )}

            {!featureConversionReady && (
              <p className="text-xs text-destructive">
                Unable to load USD pricing details. Please contact support.
              </p>
            )}

            {featureError && <p className="text-sm text-destructive">{featureError}</p>}

            {!featureGatewaysAvailable && (
              <p className="text-sm text-muted-foreground">
                Stripe payments are currently disabled. Ask an administrator to enable Stripe in
                system settings.
              </p>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={closeFeatureDialog} disabled={featureProcessing}>
                Cancel
              </Button>
              <Button onClick={handleFeaturePurchase} disabled={featureProcessing || featurePurchaseDisabled}>
                {featureProcessing ? 'Redirecting to payment…' : 'Continue to Payment'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Ad</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{adToDelete?.title}"? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteAd}>
              Delete Ad
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isReadOnly && (
        <div className="fixed bottom-4 right-4 max-w-sm">
          <Card className="bg-orange-50 border-orange-200">
            <CardContent className="p-4">
              <p className="text-sm text-orange-700">
                <strong>Read-Only Mode:</strong> {getReadOnlyReason()}
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </DashboardLayout>
  );
};

export default ManageAds;




