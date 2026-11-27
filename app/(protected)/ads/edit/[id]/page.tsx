'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from '@/lib/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { useSocialConnections } from '@/hooks/useSocialConnections';
import { usePublishProgress } from '@/hooks/usePublishProgress';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  SuggestedTokenInput,
  type TokenSuggestion,
} from '@/components/ads/inputs/SuggestedTokenInput';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ImageGallery,
  type GalleryMedia,
  normalizeGalleryMedia,
} from '@/components/ads/ImageGallery';
import { PublishProgressModal } from '@/components/ads/PublishProgressModal';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import { Save, ArrowLeft, Rocket, Loader2, Check, ChevronsUpDown } from 'lucide-react';
import { Link } from '@/lib/navigation';
import { toast } from 'sonner';
import logger from '@/lib/logger';
import {
  normalizeBusinessHours,
  type BusinessHours as NormalizableBusinessHours,
  type BusinessHourInput,
  type FullDay,
} from '@/utils/normalizeBusinessHours';
import { CAMPAIGN_OBJECTIVES, type CampaignObjective } from '@/constants/campaignObjectives';
import {
  AD_TITLE_MAX_LENGTH,
  AD_DESCRIPTION_MAX_LENGTH,
  truncateAtWordBoundary,
} from '@/constants/adCopyLimits';
import { isConnectedAccountBillingEnabled } from '@/lib/featureFlags';
import type { AppProtectedAdsEditIdPageAdImage as AdImage, AppProtectedAdsEditIdPageUiBusinessHoursKey as UiBusinessHoursKey, AppProtectedAdsEditIdPageUiBusinessHours as UiBusinessHours, AppProtectedAdsEditIdPageBusinessDay as BusinessDay, AppProtectedAdsEditIdPagePlatformConfigField as PlatformConfigField, AppProtectedAdsEditIdPageSocialLinks as SocialLinks, AppProtectedAdsEditIdPageAd as Ad, AppProtectedAdsEditIdPagePublishPlatformSettings as PublishPlatformSettings, AppProtectedAdsEditIdPageEditAdFormData as EditAdFormData, AppProtectedAdsEditIdPageHoursEntry as HoursEntry } from '@/types/pages/protected-ads';


const ADMIN_PLATFORM_OPTIONS: PlatformKey[] = [
  'google_ads',
  'facebook_ads',
  'instagram_ads',
  'tiktok_ads',
  'youtube_ads',
];

const PLATFORM_DISPLAY_INFO: Record<
  PlatformKey,
  { label: string; description: string; icon: string }
> = {
  google_ads: {
    label: 'Google Ads',
    description: 'Search, Display, and Shopping placements',
    icon: '🔍',
  },
  facebook_ads: {
    label: 'Facebook Ads',
    description: 'Meta feeds & Stories across Facebook',
    icon: '📘',
  },
  instagram_ads: {
    label: 'Instagram Ads',
    description: 'Instagram feed, Reels, and Stories',
    icon: '📸',
  },
  tiktok_ads: {
    label: 'TikTok Ads',
    description: 'Short-form video reach on TikTok',
    icon: '🎵',
  },
  youtube_ads: {
    label: 'YouTube Ads',
    description: 'In-stream and discovery video ads',
    icon: '🎥',
  },
};
const BUSINESS_DAYS: BusinessDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const createDefaultBusinessHours = (): UiBusinessHours =>
  BUSINESS_DAYS.reduce<UiBusinessHours>((acc, day) => {
    acc[day] = { open: '', close: '', closed: day === 'Sunday' };
    return acc;
  }, {});

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const SCHEDULE_SLIDER_MAX_DAYS = 90;
const SCHEDULE_SLIDER_DEFAULT_SPAN_DAYS = 7;
const SCHEDULE_SLIDER_MIN_SPAN_DAYS = 1;

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const getStartOfLocalDayMs = (date: Date): number => {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next.getTime();
};

const parseLocalDateTime = (value?: string): Date | null => {
  if (!value || value.trim().length === 0) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const toDateTimeLocalValue = (date: Date): string => {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
};

const formatScheduleDateTime = (value?: string): string => {
  const date = parseLocalDateTime(value);
  if (!date) return 'Not set';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const SERVICE_SUGGESTIONS: TokenSuggestion[] = [
  { value: 'Web Design' },
  { value: 'SEO' },
  { value: 'Content Marketing' },
  { value: 'Paid Advertising' },
  { value: 'Brand Strategy' },
  { value: 'Video Production' },
  { value: 'Copywriting' },
  { value: 'Consulting' },
  { value: 'Social Media Management' },
  { value: 'Email Marketing' },
];

const META_COMBINED_PLACEMENT_VALUE = 'meta_reels_stories_feed_combo';

const PLATFORM_PLACEMENT_OPTIONS: Record<PlatformKey, { label: string; value: string }[]> = {
  google_ads: [
    { label: 'Search', value: 'search' },
    { label: 'Display', value: 'display' },
    { label: 'YouTube & Video', value: 'video' },
  ],
  facebook_ads: [
    { label: 'Facebook Feed', value: 'facebook_feed' },
    { label: 'Facebook Marketplace', value: 'facebook_marketplace' },
    { label: 'Facebook Reels', value: 'facebook_reels' },
    { label: 'Facebook Right Column', value: 'facebook_right_column' },
    { label: 'Facebook In-stream Video', value: 'facebook_instream_video' },
    { label: 'Facebook Search Results', value: 'facebook_search' },
    { label: 'Facebook Instant Articles', value: 'facebook_instant_article' },
    { label: 'IG+FB Video – Reels/Stories/Feed', value: META_COMBINED_PLACEMENT_VALUE },
  ],
  instagram_ads: [
    { label: 'Instagram Feed', value: 'instagram_feed' },
    { label: 'Instagram Stories', value: 'instagram_story' },
    { label: 'Instagram Reels', value: 'instagram_reels' },
    { label: 'Instagram Explore', value: 'instagram_explore' },
    { label: 'IG+FB Video – Reels/Stories/Feed', value: META_COMBINED_PLACEMENT_VALUE },
  ],
  tiktok_ads: [
    { label: 'In-feed', value: 'in_feed' },
    { label: 'TopView', value: 'topview' },
    { label: 'Stories', value: 'stories' },
  ],
  youtube_ads: [
    { label: 'Skippable In-stream', value: 'skippable' },
    { label: 'Non-skippable In-stream', value: 'non_skippable' },
    { label: 'Bumper', value: 'bumper' },
  ],
};

const DEFAULT_PLATFORM_PLACEMENTS: Record<PlatformKey, string> = (
  Object.keys(PLATFORM_PLACEMENT_OPTIONS) as PlatformKey[]
).reduce((acc, platform) => {
  acc[platform] = PLATFORM_PLACEMENT_OPTIONS[platform]
    .map((option) => option.value)
    .join(',');
  return acc;
}, {} as Record<PlatformKey, string>);

const PLACEMENT_VALUE_ALIASES: Record<string, string[]> = {
  instagram_stories: ['instagram_story'],
  meta_feed_story: ['facebook_feed', 'facebook_story'],
  meta_reels_video: ['facebook_reels', 'facebook_instream_video'],
  facebook_video_feeds: ['facebook_reels'],
  video_feeds: ['facebook_reels'],
  performance_max: ['display'],
};

const PLATFORM_PLACEMENT_VALUE_SET: Record<PlatformKey, Set<string>> = (
  Object.keys(PLATFORM_PLACEMENT_OPTIONS) as PlatformKey[]
).reduce((acc, platform) => {
  acc[platform] = new Set(PLATFORM_PLACEMENT_OPTIONS[platform].map((option) => option.value));
  return acc;
}, {} as Record<PlatformKey, Set<string>>);

const PLACEMENT_LABELS: Record<string, string> = Object.values(PLATFORM_PLACEMENT_OPTIONS)
  .flat()
  .reduce<Record<string, string>>((acc, option) => {
    acc[option.value] = option.label;
    return acc;
  }, {});

const parsePlacementList = (value: string | undefined): string[] => {
  if (!value) return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
};

const normalizePlacementSelection = (
  platform: PlatformKey,
  value: string | undefined,
): string | undefined => {
  const allowedValues = PLATFORM_PLACEMENT_VALUE_SET[platform];
  const normalized = parsePlacementList(value?.toLowerCase())
    .flatMap((entry) => PLACEMENT_VALUE_ALIASES[entry] ?? [entry])
    .filter((entry) => allowedValues.has(entry));
  if (!normalized.length) return undefined;
  return Array.from(new Set(normalized)).join(',');
};

const formatPlacementLabel = (value: string): string => {
  if (PLACEMENT_LABELS[value]) {
    return PLACEMENT_LABELS[value];
  }
  return value
    .split(/[_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const GENDER_OPTIONS = [
  { label: 'All genders', value: 'all' },
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
];

const PLATFORM_CONFIG_FIELDS: Partial<Record<PlatformKey, PlatformConfigField[]>> = {
  google_ads: [
    {
      key: 'keywords',
      label: 'Keyword themes',
      type: 'textarea',
      placeholder: 'e.g., digital marketing agency, seo services',
    },
    {
      key: 'locations',
      label: 'Locations',
      type: 'textarea',
      placeholder: 'United States, Canada, Australia',
    },
  ],
  facebook_ads: [
    { key: 'locations', label: 'Locations', type: 'textarea', placeholder: 'California, United States' },
    { key: 'interests', label: 'Interests', type: 'textarea', placeholder: 'Marketing, Entrepreneurship' },
    { key: 'minAge', label: 'Minimum age', type: 'number' },
    { key: 'maxAge', label: 'Maximum age', type: 'number' },
    { key: 'gender', label: 'Gender', type: 'select', options: GENDER_OPTIONS },
  ],
  instagram_ads: [
    { key: 'locations', label: 'Locations', type: 'textarea', placeholder: 'Canada, United Kingdom' },
    { key: 'interests', label: 'Interests', type: 'textarea', placeholder: 'Fashion, Lifestyle' },
    { key: 'minAge', label: 'Minimum age', type: 'number' },
    { key: 'maxAge', label: 'Maximum age', type: 'number' },
    { key: 'gender', label: 'Gender', type: 'select', options: GENDER_OPTIONS },
  ],
  tiktok_ads: [
    { key: 'locations', label: 'Locations', type: 'textarea', placeholder: 'United States, Australia' },
    { key: 'interests', label: 'Interests', type: 'textarea', placeholder: 'Ecommerce, Tech gadgets' },
    { key: 'minAge', label: 'Minimum age', type: 'number' },
    { key: 'maxAge', label: 'Maximum age', type: 'number' },
  ],
  youtube_ads: [
    { key: 'locations', label: 'Locations', type: 'textarea', placeholder: 'United States, Canada' },
    { key: 'keywords', label: 'Topics / keywords', type: 'textarea', placeholder: 'marketing tips, branding' },
  ],
};

const isValidUrl = (value: string): boolean => {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const isSupportedPlatform = (platform: string | null | undefined): platform is PlatformKey => {
  if (!platform) return false;
  return ADMIN_PLATFORM_OPTIONS.includes(platform as PlatformKey);
};

const pickPrimaryImageUrl = (items: AdImage[]): string | null => {
  if (items.length === 0) return null;
  const ordered = [...items].sort((a, b) => a.display_order - b.display_order);
  const primaryImage = ordered.find((item) => item.type === 'image' && item.is_primary);
  if (primaryImage) return primaryImage.url;
  const firstImage = ordered.find((item) => item.type === 'image');
  if (firstImage) return firstImage.url;
  return null;
};

const pickPrimaryVideoUrl = (items: AdImage[]): string | null => {
  if (items.length === 0) return null;
  const ordered = [...items].sort((a, b) => a.display_order - b.display_order);
  const primaryVideo = ordered.find((item) => item.type === 'video' && item.is_primary);
  if (primaryVideo) return primaryVideo.url;
  const firstVideo = ordered.find((item) => item.type === 'video');
  return firstVideo?.url ?? null;
};

const EditAd = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, userProfile } = useAuth();
  const { canEditAds, getReadOnlyReason } = useSubscriptionStatus();
  const { getDefaultConnection } = useSocialConnections();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ad, setAd] = useState<Ad | null>(null);
  const [adImages, setAdImages] = useState<AdImage[]>([]);
  const [formData, setFormData] = useState<EditAdFormData>({
    title: '',
    description: '',
    objective: 'awareness',
    cta_text: '',
    cta_url: '',
    services: [],
    budget: 0,
    audience_demographics: '',
    show_audience_label: false,
    business_hours: createDefaultBusinessHours(),
    social_links: {},
  });
  const [availablePlatforms, setAvailablePlatforms] =
    useState<PlatformKey[]>(ADMIN_PLATFORM_OPTIONS);
  const [selectedPublishPlatforms, setSelectedPublishPlatforms] = useState<PlatformKey[]>([]);
  const [platformsLoading, setPlatformsLoading] = useState(false);
  const [publishLoading, setPublishLoading] = useState(false);
  const [publishProgressOpen, setPublishProgressOpen] = useState(false);
  const [publishProgressAdId, setPublishProgressAdId] = useState<string | null>(null);
  const [publishProgressAdTitle, setPublishProgressAdTitle] = useState('');
  const [publishProgressPlatforms, setPublishProgressPlatforms] = useState<PlatformKey[]>([]);
  const [placementPopoverOpen, setPlacementPopoverOpen] = useState<
    Partial<Record<PlatformKey, boolean>>
  >({});
  const [savedPlatformConfigs, setSavedPlatformConfigs] = useState<
    Partial<Record<PlatformKey, PublishPlatformSettings>>
  >({});
  const isReadOnly = !canEditAds();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const readOnlyReasonMessage = getReadOnlyReason();
  const connectedBillingEnabled = isConnectedAccountBillingEnabled();
  const publishProgress = usePublishProgress({
    adId: publishProgressAdId,
    platforms: publishProgressPlatforms,
    enabled: publishProgressOpen && Boolean(publishProgressAdId),
  });
  const scheduleRangeAnchorDate = useMemo(() => {
    const anchor = new Date();
    anchor.setHours(0, 0, 0, 0);
    return anchor;
  }, []);

  const resolvedPlatforms = useMemo(
    () => (availablePlatforms.length ? availablePlatforms : ADMIN_PLATFORM_OPTIONS),
    [availablePlatforms],
  );

  const renderablePlatforms = useMemo(
    () =>
      ADMIN_PLATFORM_OPTIONS.filter((platform) =>
        resolvedPlatforms.includes(platform),
      ),
    [resolvedPlatforms],
  );

  useEffect(() => {
    setSelectedPublishPlatforms((prev) =>
      prev.filter((platform) => resolvedPlatforms.includes(platform)),
    );
  }, [resolvedPlatforms]);

  useEffect(() => {
    if (ad?.publishing_platforms && Array.isArray(ad.publishing_platforms)) {
      const normalized = ad.publishing_platforms.filter((platform) =>
        isSupportedPlatform(platform),
      );
      setSelectedPublishPlatforms(normalized);
    }
  }, [ad?.publishing_platforms]);

  useEffect(() => {
    if (!selectedPublishPlatforms.length) {
      return;
    }

    setSavedPlatformConfigs((prev) => {
      let changed = false;
      const next = { ...prev };

      selectedPublishPlatforms.forEach((platform) => {
        const existing = next[platform] ?? {};
        const normalizedPlacement =
          typeof existing.placement === 'string'
            ? normalizePlacementSelection(platform, existing.placement)
            : undefined;

        if (normalizedPlacement) {
          if (normalizedPlacement !== existing.placement) {
            next[platform] = {
              ...existing,
              placement: normalizedPlacement,
            };
            changed = true;
          }
          return;
        }

        const defaultPlacement = DEFAULT_PLATFORM_PLACEMENTS[platform];
        if (!defaultPlacement) return;

        next[platform] = {
          ...existing,
          placement: defaultPlacement,
        };
        changed = true;
      });

      return changed ? next : prev;
    });
  }, [selectedPublishPlatforms]);

  const selectedPlatformConnectionIds = useMemo<
    Partial<Record<PlatformKey, string>>
  >(() => {
    return selectedPublishPlatforms.reduce((acc, platform) => {
      const connection = getDefaultConnection(platform);
      if (connection?.id) {
        acc[platform] = connection.id;
      }
      return acc;
    }, {} as Partial<Record<PlatformKey, string>>);
  }, [getDefaultConnection, selectedPublishPlatforms]);

  useEffect(() => {
    if (!isAdmin) {
      setAvailablePlatforms(ADMIN_PLATFORM_OPTIONS);
      return;
    }

    let isActive = true;
    const loadPlatforms = async () => {
      setPlatformsLoading(true);
      try {
        const { data, error } = await supabase
          .from('platform_configurations')
          .select('platform, enabled');

        if (error) throw error;

        const enabled = ((data ?? []) as Array<{ platform: string | null; enabled?: boolean }>)
          .filter((item) => item.enabled && isSupportedPlatform(item.platform))
          .map((item) => item.platform as PlatformKey);

        const next = enabled.length ? enabled : ADMIN_PLATFORM_OPTIONS;
        if (isActive) {
          setAvailablePlatforms(next);
        }
      } catch (error) {
        logger.error('Failed to load platform settings', error);
        toast.error('Unable to load platform settings. Showing defaults.');
        if (isActive) {
          setAvailablePlatforms(ADMIN_PLATFORM_OPTIONS);
        }
      } finally {
        if (isActive) {
          setPlatformsLoading(false);
        }
      }
    };

    loadPlatforms();

    return () => {
      isActive = false;
    };
  }, [isAdmin]);

  const canPublishAd = ad?.status === 'approved';

  const publishDisabledReason = useMemo(() => {
    if (!selectedPublishPlatforms.length) {
      return 'Select at least one platform';
    }
    if (!canPublishAd) {
      return 'Ad must be approved before publishing';
    }
    return null;
  }, [selectedPublishPlatforms, canPublishAd]);

  const ensureSupabaseSession = useCallback(async () => {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (!error && session) {
      return session;
    }
    const { data, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !data.session) {
      throw new Error('Session expired. Please refresh and try again.');
    }
    return data.session;
  }, []);

  const fetchAdData = useCallback(async () => {
    if (!user || !id) {
      logger.warn('Missing user or id while loading ad');
      return;
    }

    logger.debug('Fetching ad data');

    try {
      // Fetch ad data
      const { data: adData, error: adError } = await (supabase.from('ads') as any)
        .select('*')
        .eq('id', id)
        .single();

      logger.debug('Ad data response received');

      if (adError) throw adError;

      const isOwner = adData?.user_id ? adData.user_id === user.id : false;
      if (!isAdmin && !isOwner) {
        logger.warn('User attempted to edit ad without permission', {
          adId: id,
          userId: user.id,
        });
        toast.error('You do not have permission to edit this ad');
        navigate('/ads/manage');
        return;
      }

      setAd(adData);

      const loadPublicationConfigs = async () => {
        const { data: publicationConfigs, error: publicationError } = await (
          supabase.from('ad_platform_publications') as any
        )
          .select('platform, metadata')
          .eq('ad_id', id);
        if (publicationError) {
          throw publicationError;
        }
        return (
          publicationConfigs?.reduce(
            (
              acc: Partial<Record<PlatformKey, PublishPlatformSettings>>,
              row: { platform: string; metadata?: unknown },
            ) => {
              if (!isSupportedPlatform(row.platform)) return acc;
              const metadata = (row.metadata || {}) as { platform_config?: PublishPlatformSettings };
              const platformConfig =
                metadata?.platform_config && typeof metadata.platform_config === 'object'
                  ? metadata.platform_config
                  : undefined;
              if (platformConfig) {
                const normalizedConfig: PublishPlatformSettings = { ...platformConfig };
                if (typeof normalizedConfig.placement === 'string') {
                  const normalizedPlacement = normalizePlacementSelection(
                    row.platform,
                    normalizedConfig.placement,
                  );
                  if (normalizedPlacement) {
                    normalizedConfig.placement = normalizedPlacement;
                  } else {
                    delete normalizedConfig.placement;
                  }
                }
                acc[row.platform] = normalizedConfig;
              }
              return acc;
            },
            {} as Partial<Record<PlatformKey, PublishPlatformSettings>>,
          ) ?? {}
        );
      };

      const loadGalleryImages = async () => {
        await ensureSupabaseSession();
        const { data: imageData, error: imageError } = await (supabase.from('ad_images') as any)
          .select(
            'id, image_url, display_order, is_primary, media_type, bucket, mime_type, file_size',
          )
          .eq('ad_id', id)
          .order('display_order');
        if (imageError) {
          throw imageError;
        }
        return normalizeGalleryMedia(imageData ?? []);
      };

      const [publicationResult, galleryResult] = await Promise.allSettled([
        loadPublicationConfigs(),
        loadGalleryImages(),
      ]);

      if (publicationResult.status === 'fulfilled') {
        setSavedPlatformConfigs(publicationResult.value);
      } else {
        logger.warn('Failed to load existing platform configs', publicationResult.reason);
      }

      if (galleryResult.status === 'fulfilled') {
        setAdImages(galleryResult.value);
      } else {
        logger.error('Error fetching ad images', galleryResult.reason);
        toast.error('Failed to load gallery images');
        setAdImages([]);
      }

      // Log the business hours structure
      logger.debug('Business hours fetched from DB');

      // Normalize possible different shapes coming from DB
      const normalizeBusinessHoursToUI = (hours: unknown): UiBusinessHours => {
        const dayKeyToName: Record<string, BusinessDay> = {
          mon: 'Monday',
          tue: 'Tuesday',
          wed: 'Wednesday',
          thu: 'Thursday',
          fri: 'Friday',
          sat: 'Saturday',
          sun: 'Sunday',
        };
        const nameToName: Record<string, BusinessDay> = {
          Monday: 'Monday',
          Tuesday: 'Tuesday',
          Wednesday: 'Wednesday',
          Thursday: 'Thursday',
          Friday: 'Friday',
          Saturday: 'Saturday',
          Sunday: 'Sunday',
        };
        const result: UiBusinessHours = {};
        if (hours && typeof hours === 'object') {
          const obj = hours as Record<string, HoursEntry>;
          Object.entries(obj).forEach(([key, value]) => {
            const dayName = dayKeyToName[key] || nameToName[key];
            if (!dayName) return;
            result[dayName] = {
              open: value?.open || '',
              close: value?.close || '',
              closed:
                typeof value?.closed === 'boolean'
                  ? value.closed
                  : !value?.open && !value?.close,
            };
          });
        }
        BUSINESS_DAYS.forEach((day) => {
          if (!result[day]) {
            result[day] = { open: '', close: '', closed: day === 'Sunday' };
          }
        });
        return result;
      };

      // Map twitter -> x if present
      const normalizeSocialLinks = (links: unknown): SocialLinks => {
        const src = (links || {}) as Record<string, string>;
        const normalized: SocialLinks = { ...src };
        if (src.twitter && !src.x) {
          normalized.x = src.twitter;
          delete normalized.twitter;
        }
        return normalized;
      };

      setFormData({
        title: adData.title || '',
        description: adData.description || '',
        objective: (adData.objective as CampaignObjective) || 'awareness',
        cta_text: adData.cta_text || '',
        cta_url: adData.cta_url || '',
        services: adData.services || [],
        budget: adData.budget || 0,
        audience_demographics: adData.audience_demographics || '',
        show_audience_label: Boolean(adData.show_audience_label),
        business_hours: normalizeBusinessHoursToUI(adData.business_hours),
        social_links: normalizeSocialLinks(adData.social_links),
      });

      logger.debug('Form data set');
    } catch (error) {
      logger.error('Error fetching ad data', error);
      toast.error('Failed to load ad data');
      navigate('/ads/manage');
    } finally {
      setLoading(false);
    }
  }, [id, user, isAdmin, navigate, ensureSupabaseSession]);

  useEffect(() => {
    if (!id) return;
    if (isReadOnly) {
      toast.error(readOnlyReasonMessage ?? 'You do not have permission to edit ads');
      navigate('/ads/manage');
      return;
    }
    fetchAdData();
  }, [id, isReadOnly, readOnlyReasonMessage, fetchAdData, navigate]);

  const applyAdCopyLimits = (fieldName: string, inputValue: unknown): unknown => {
    if (typeof inputValue !== 'string') {
      return inputValue;
    }
    if (fieldName === 'title') {
      return truncateAtWordBoundary(inputValue, AD_TITLE_MAX_LENGTH);
    }
    if (fieldName === 'description') {
      return truncateAtWordBoundary(inputValue, AD_DESCRIPTION_MAX_LENGTH);
    }
    return inputValue;
  };

  const handleInputChange = <K extends keyof EditAdFormData>(
    field: K,
    value: EditAdFormData[K],
  ) => {
    const normalizedValue = applyAdCopyLimits(field as string, value);
    setFormData((prev) => ({
      ...prev,
      [field]: normalizedValue,
    }));
  };

  const handleBusinessHours = (day: BusinessDay, field: 'open' | 'close', value: string) => {
    logger.debug('Updating business hours');
    setFormData((prev) => {
      const existing = prev.business_hours[day] ?? { open: '', close: '', closed: false };
      return {
        ...prev,
        business_hours: {
          ...prev.business_hours,
          [day]: {
            ...existing,
            [field]: value,
            closed: false,
          },
        },
      };
    });
  };

  const handleBusinessDayClosed = (day: BusinessDay, closed: boolean) => {
    setFormData((prev) => {
      const existing = prev.business_hours[day] ?? { open: '', close: '', closed: true };
      const nextEntry = closed
        ? { open: '', close: '', closed: true }
        : { ...existing, closed: false };
      return {
        ...prev,
        business_hours: {
          ...prev.business_hours,
          [day]: nextEntry,
        },
      };
    });
  };

  const handleImagesChange = (images: GalleryMedia[]) => {
    logger.debug('Images changed');
    setAdImages(normalizeGalleryMedia(images));
  };

  const togglePlatformSelection = (platform: PlatformKey, checked: boolean) => {
    setSelectedPublishPlatforms((prev) => {
      if (checked) {
        if (prev.includes(platform)) {
          return prev;
        }
        return [...prev, platform];
      }
      return prev.filter((item) => item !== platform);
    });
  };

  const handlePlatformConfigChange = (
    platform: PlatformKey,
    field: keyof PublishPlatformSettings,
    value: string | number | undefined,
  ) => {
    setSavedPlatformConfigs((prev) => {
      const existing = prev[platform] ?? {};
      let normalizedValue = value;
      if (field === 'placement' && typeof value === 'string') {
        normalizedValue = normalizePlacementSelection(platform, value);
      }
      const nextValue =
        normalizedValue === '' ||
        normalizedValue === null ||
        typeof normalizedValue === 'undefined'
          ? undefined
          : normalizedValue;
      const nextConfig = { ...existing };
      if (typeof nextValue === 'undefined') {
        delete (nextConfig as Record<string, string | number | undefined>)[field];
      } else {
        (nextConfig as Record<string, string | number | undefined>)[field] = nextValue;
      }
      const nextState = { ...prev };
      if (Object.keys(nextConfig).length === 0) {
        delete nextState[platform];
      } else {
        nextState[platform] = nextConfig;
      }
      return nextState;
    });
  };

  const handleScheduleRangeChange = (
    platform: PlatformKey,
    field: 'startDate' | 'endDate',
    value: string,
  ) => {
    const nextValue = value.trim();
    if (!nextValue) {
      handlePlatformConfigChange(platform, field, undefined);
      return;
    }

    const config = savedPlatformConfigs[platform] ?? {};
    const currentStart =
      typeof config.startDate === 'string' ? config.startDate : '';
    const currentEnd =
      typeof config.endDate === 'string' ? config.endDate : '';

    if (field === 'startDate') {
      handlePlatformConfigChange(platform, 'startDate', nextValue);
      if (
        currentEnd &&
        new Date(currentEnd).getTime() <= new Date(nextValue).getTime()
      ) {
        handlePlatformConfigChange(platform, 'endDate', undefined);
      }
      return;
    }

    const normalizedEnd =
      currentStart && nextValue < currentStart ? currentStart : nextValue;
    handlePlatformConfigChange(platform, 'endDate', normalizedEnd);
  };

  const getScheduleSliderValue = (
    startDateValue: string | undefined,
    endDateValue: string | undefined,
  ): [number, number] => {
    const startDate = parseLocalDateTime(startDateValue);
    const endDate = parseLocalDateTime(endDateValue);
    const anchorMs = getStartOfLocalDayMs(scheduleRangeAnchorDate);
    const fallbackEnd = Math.min(
      SCHEDULE_SLIDER_MAX_DAYS,
      SCHEDULE_SLIDER_DEFAULT_SPAN_DAYS,
    );

    if (
      !startDate ||
      !endDate ||
      endDate.getTime() <= startDate.getTime()
    ) {
      return [0, fallbackEnd];
    }

    const startOffsetRaw = Math.round(
      (getStartOfLocalDayMs(startDate) - anchorMs) / DAY_IN_MS,
    );
    const endOffsetRaw = Math.round(
      (getStartOfLocalDayMs(endDate) - anchorMs) / DAY_IN_MS,
    );

    const startOffset = clampNumber(
      startOffsetRaw,
      0,
      SCHEDULE_SLIDER_MAX_DAYS - SCHEDULE_SLIDER_MIN_SPAN_DAYS,
    );
    const endOffset = clampNumber(
      endOffsetRaw,
      startOffset + SCHEDULE_SLIDER_MIN_SPAN_DAYS,
      SCHEDULE_SLIDER_MAX_DAYS,
    );
    return [startOffset, endOffset];
  };

  const handleScheduleSliderChange = (platform: PlatformKey, nextValues: number[]) => {
    if (!Array.isArray(nextValues) || nextValues.length < 2) return;

    const rawStart = Math.min(nextValues[0], nextValues[1]);
    const rawEnd = Math.max(nextValues[0], nextValues[1]);
    const startOffset = clampNumber(
      Math.round(rawStart),
      0,
      SCHEDULE_SLIDER_MAX_DAYS - SCHEDULE_SLIDER_MIN_SPAN_DAYS,
    );
    const endOffset = clampNumber(
      Math.round(rawEnd),
      startOffset + SCHEDULE_SLIDER_MIN_SPAN_DAYS,
      SCHEDULE_SLIDER_MAX_DAYS,
    );

    const config = savedPlatformConfigs[platform] ?? {};
    const existingStart = parseLocalDateTime(
      typeof config.startDate === 'string' ? config.startDate : undefined,
    );
    const existingEnd = parseLocalDateTime(
      typeof config.endDate === 'string' ? config.endDate : undefined,
    );

    const nextStartDate = new Date(
      scheduleRangeAnchorDate.getTime() + startOffset * DAY_IN_MS,
    );
    const nextEndDate = new Date(
      scheduleRangeAnchorDate.getTime() + endOffset * DAY_IN_MS,
    );

    nextStartDate.setHours(existingStart?.getHours() ?? 9, existingStart?.getMinutes() ?? 0, 0, 0);
    nextEndDate.setHours(existingEnd?.getHours() ?? 18, existingEnd?.getMinutes() ?? 0, 0, 0);

    if (nextEndDate.getTime() <= nextStartDate.getTime()) {
      nextEndDate.setDate(nextStartDate.getDate() + 1);
    }

    handlePlatformConfigChange(platform, 'startDate', toDateTimeLocalValue(nextStartDate));
    handlePlatformConfigChange(platform, 'endDate', toDateTimeLocalValue(nextEndDate));
  };

  const updatePlacementSelection = (platform: PlatformKey, value: string) => {
    const currentPlacements = parsePlacementList(
      (savedPlatformConfigs[platform]?.placement as string | undefined) ?? '',
    );
    if (value === '__clear__') {
      handlePlatformConfigChange(platform, 'placement', undefined);
      return;
    }

    const selections = new Set(currentPlacements);
    if (selections.has(value)) {
      selections.delete(value);
    } else {
      selections.add(value);
    }

    handlePlatformConfigChange(platform, 'placement', Array.from(selections).join(','));
  };

  const handleResetPlatformConfig = (platform: PlatformKey) => {
    setSavedPlatformConfigs((prev) => {
      if (!prev[platform]) return prev;
      const next = { ...prev };
      delete next[platform];
      return next;
    });
  };

  const renderPlatformSpecificFields = (platform: PlatformKey) => {
    const config = savedPlatformConfigs[platform] ?? {};
    const fields = PLATFORM_CONFIG_FIELDS[platform];
    if (!fields?.length) return null;
    return (
      <div className="grid gap-4">
        {fields.map((field) => {
          const currentValue = config[field.key];
          const stringValue =
            typeof currentValue === 'number' ? String(currentValue) : (currentValue as string) ?? '';
          if (field.type === 'textarea') {
            return (
              <div key={field.key}>
                <Label>{field.label}</Label>
                <Textarea
                  rows={3}
                  value={stringValue}
                  onChange={(event) =>
                    handlePlatformConfigChange(platform, field.key, event.target.value)
                  }
                  placeholder={field.placeholder}
                />
              </div>
            );
          }
          if (field.type === 'number') {
            return (
              <div key={field.key}>
                <Label>{field.label}</Label>
                <Input
                  type="number"
                  value={stringValue}
                  onChange={(event) =>
                    handlePlatformConfigChange(platform, field.key, event.target.value)
                  }
                  placeholder={field.placeholder}
                />
              </div>
            );
          }
          if (field.type === 'select' && field.options) {
            const resolvedSelectValue = stringValue || undefined;
            return (
              <div key={field.key}>
                <Label>{field.label}</Label>
                <Select
                  value={resolvedSelectValue}
                  onValueChange={(value) => handlePlatformConfigChange(platform, field.key, value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={`Choose ${field.label.toLowerCase()}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          }
          return (
            <div key={field.key}>
              <Label>{field.label}</Label>
              <Input
                value={stringValue}
                onChange={(event) =>
                  handlePlatformConfigChange(platform, field.key, event.target.value)
                }
                placeholder={field.placeholder}
              />
            </div>
          );
        })}
      </div>
    );
  };

  const renderPlatformConfigEditor = (platform: PlatformKey) => {
    const config = savedPlatformConfigs[platform] ?? {};
    const hasConfig = Object.keys(config).length > 0;
    const placementOptions = PLATFORM_PLACEMENT_OPTIONS[platform] || [];
    const startDate =
      typeof config.startDate === 'string' ? config.startDate : '';
    const endDate = typeof config.endDate === 'string' ? config.endDate : '';
    const scheduleSliderValue = getScheduleSliderValue(startDate, endDate);
    const selectedPlacements = parsePlacementList(
      typeof config.placement === 'string' ? config.placement : '',
    );
    return (
      <div className="space-y-4 pt-2">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label>Daily budget override</Label>
            <Input
              type="number"
              min={0}
              value={
                typeof config.budget === 'number' || typeof config.budget === 'string'
                  ? String(config.budget)
                  : ''
              }
              onChange={(event) =>
                handlePlatformConfigChange(platform, 'budget', event.target.value)
              }
              placeholder="Optional"
            />
          </div>
          <div>
            <Label>Placement / Ad format<InfoTip term="placement" /></Label>
            {placementOptions.length ? (
              <div className="space-y-2">
                <Popover
                  open={Boolean(placementPopoverOpen[platform])}
                  onOpenChange={(open) =>
                    setPlacementPopoverOpen((prev) => ({
                      ...prev,
                      [platform]: open,
                    }))
                  }
                >
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      className="w-full justify-between overflow-hidden"
                    >
                      {selectedPlacements.length === 0
                        ? 'Select placements'
                        : selectedPlacements.length <= 2
                          ? selectedPlacements.map((value) => formatPlacementLabel(value)).join(', ')
                          : `${
                              selectedPlacements
                                .slice(0, 2)
                                .map((value) => formatPlacementLabel(value))
                                .join(', ')
                            } +${selectedPlacements.length - 2} more`}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50 overflow-hidden" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                    <Command>
                      <CommandInput placeholder="Search placements..." />
                      <CommandList>
                        <CommandEmpty>No placements found.</CommandEmpty>
                        <CommandGroup>
                          {placementOptions.map((option) => {
                            const isSelected = selectedPlacements.includes(option.value);
                            return (
                              <CommandItem
                                key={option.value}
                                value={option.value}
                                onSelect={() => updatePlacementSelection(platform, option.value)}
                              >
                                <div
                                  className={`mr-2 flex h-4 w-4 items-center justify-center rounded-sm border ${
                                    isSelected
                                      ? 'border-primary bg-primary text-primary-foreground'
                                      : 'border-input bg-background'
                                  }`}
                                >
                                  {isSelected && <Check className="h-3 w-3" />}
                                </div>
                                <span>{option.label}</span>
                              </CommandItem>
                            );
                          })}
                          <CommandItem
                            value="__clear__"
                            onSelect={() => updatePlacementSelection(platform, '__clear__')}
                          >
                            Clear placements
                          </CommandItem>
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {selectedPlacements.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedPlacements.map((value) => (
                      <Badge key={value} variant="secondary">
                        {formatPlacementLabel(value)}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Input
                value={typeof config.placement === 'string' ? config.placement : ''}
                onChange={(event) =>
                  handlePlatformConfigChange(platform, 'placement', event.target.value)
                }
                placeholder="Describe preferred placement"
              />
            )}
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Schedule range</Label>
            <div className="rounded-md border px-3 py-4">
              <Slider
                min={0}
                max={SCHEDULE_SLIDER_MAX_DAYS}
                step={1}
                minStepsBetweenThumbs={SCHEDULE_SLIDER_MIN_SPAN_DAYS}
                value={scheduleSliderValue}
                onValueChange={(value) => handleScheduleSliderChange(platform, value)}
              />
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>Today</span>
                <span>+{SCHEDULE_SLIDER_MAX_DAYS} days</span>
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-[1fr_auto_1fr]">
              <Input
                type="datetime-local"
                value={startDate}
                max={endDate || undefined}
                onChange={(event) =>
                  handleScheduleRangeChange(platform, 'startDate', event.target.value)
                }
              />
              <span className="self-center text-center text-xs text-muted-foreground">
                to
              </span>
              <Input
                type="datetime-local"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) =>
                  handleScheduleRangeChange(platform, 'endDate', event.target.value)
                }
              />
            </div>
            <div className="text-xs text-muted-foreground">
              {formatScheduleDateTime(startDate)} to {formatScheduleDateTime(endDate)}
            </div>
          </div>
        </div>
        {renderPlatformSpecificFields(platform)}
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleResetPlatformConfig(platform)}
            disabled={!hasConfig}
          >
            Reset settings
          </Button>
        </div>
      </div>
    );
  };

  const openPublishProgress = (adId: string, adTitle: string, platforms: PlatformKey[]) => {
    setPublishProgressAdId(adId);
    setPublishProgressAdTitle(adTitle);
    setPublishProgressPlatforms(platforms);
    setPublishProgressOpen(true);
  };

  const closePublishProgress = () => {
    setPublishProgressOpen(false);
  };

  const navigateToPublishDetails = (adId: string | null) => {
    if (!adId) return;
    setPublishProgressOpen(false);
    navigate(`/ads/manage?statusAd=${encodeURIComponent(adId)}`);
  };

  const handleAdminPublish = async () => {
    if (!id) {
      toast.error('Missing ad identifier for publishing');
      return;
    }

    if (!selectedPublishPlatforms.length) {
      toast.error('Select at least one platform to publish');
      return;
    }

    if (!canPublishAd) {
      toast.error('Only approved ads can be published to platforms');
      return;
    }

    const platformConfigsPayload = selectedPublishPlatforms.reduce<
      Partial<Record<PlatformKey, PublishPlatformSettings>>
    >((acc, platform) => {
      const config = savedPlatformConfigs[platform];
      if (config) {
        const nextConfig: PublishPlatformSettings = { ...config };
        if (typeof nextConfig.placement === 'string') {
          const normalizedPlacement = normalizePlacementSelection(platform, nextConfig.placement);
          if (normalizedPlacement) {
            nextConfig.placement = normalizedPlacement;
          } else {
            delete nextConfig.placement;
          }
        }
        acc[platform] = nextConfig;
      }
      return acc;
    }, {});

    openPublishProgress(id, ad?.title ?? formData.title, selectedPublishPlatforms);
    setPublishLoading(true);
    try {
      const { data: preflightData, error: preflightError } = await supabase.functions.invoke<{
        success: boolean;
        checks?: Array<{
          platform: PlatformKey;
          passed: boolean;
          selectedConnectionId: string | null;
        }>;
        blockingIssues?: Array<{
          platform: PlatformKey;
          errorClass: string;
          errorCode: string;
          message: string;
          field?: string;
        }>;
      }>('platform-publish-preflight', {
        body: {
          adId: id,
          platforms: selectedPublishPlatforms,
          ...(Object.keys(platformConfigsPayload).length
            ? { platformConfigs: platformConfigsPayload }
            : {}),
          ...(Object.keys(selectedPlatformConnectionIds).length
            ? { platformConnectionIds: selectedPlatformConnectionIds }
            : {}),
          persistBlockingIssues: true,
          requestContext: 'ads_edit',
        },
      });

      if (preflightError) {
        throw new Error(
          preflightError.message || 'Publishing preflight failed to run',
        );
      }

      if (!preflightData?.success) {
        const firstIssue = preflightData?.blockingIssues?.[0];
        const issuePlatform = firstIssue?.platform
          ? PLATFORM_DISPLAY_INFO[firstIssue.platform]?.label ?? firstIssue.platform
          : null;
        const issueField = firstIssue?.field ? ` (${firstIssue.field})` : '';
        const issueMessage = firstIssue?.message ??
          'Publishing requirements were not met for one or more platforms.';
        throw new Error(
          issuePlatform ? `${issuePlatform}${issueField}: ${issueMessage}` : issueMessage,
        );
      }

      const { error } = await supabase.functions.invoke('publish-to-platforms', {
        body: {
          adId: id,
          platforms: selectedPublishPlatforms,
          ...(Object.keys(platformConfigsPayload).length
            ? { platformConfigs: platformConfigsPayload }
            : {}),
          ...(Object.keys(selectedPlatformConnectionIds).length
            ? { platformConnectionIds: selectedPlatformConnectionIds }
            : {}),
        },
      });

      if (error) {
        throw new Error(error.message || 'Failed to start publishing');
      }

      toast.success('Publishing started successfully.');
      void publishProgress.refresh();
      return;
    } catch (error) {
      logger.error('Failed to publish ad to platforms', error);
      const message = error instanceof Error ? error.message : 'Failed to publish ad';
      toast.error(message);
      navigateToPublishDetails(id);
    } finally {
      setPublishLoading(false);
    }
  };

  const handleSave = async () => {
    logger.debug('Starting save process');
    logger.debug('Saving ad data');

    if (isReadOnly) {
      const reason = getReadOnlyReason() || 'You cannot edit ads at this time';
      logger.warn('Cannot edit ads', reason);
      toast.error(reason);
      return;
    }

    if (!formData.title.trim() || !formData.description.trim()) {
      logger.warn('Validation failed - missing required fields');
      toast.error('Please fill in all required fields');
      return;
    }

    if (!user || !id) {
      logger.error('Missing user or ad ID during save');
      toast.error('User authentication or ad ID missing');
      return;
    }

    const validationMessages: string[] = [];
    if (formData.cta_url && !isValidUrl(formData.cta_url)) {
      validationMessages.push('Enter a valid call-to-action URL (including http/https).');
    }
    if ((formData.cta_text && !formData.cta_url) || (!formData.cta_text && formData.cta_url)) {
      validationMessages.push('Provide both CTA text and URL, or leave both blank.');
    }
    if (formData.budget < 0) {
      validationMessages.push('Budget cannot be negative.');
    }
    const invalidBusinessDays = BUSINESS_DAYS.filter((day) => {
      const entry = formData.business_hours[day];
      if (!entry || entry.closed) return false;
      return !entry.open || !entry.close;
    });
    if (invalidBusinessDays.length) {
      validationMessages.push(
        `${invalidBusinessDays[0]} needs both opening and closing times or should be marked closed.`,
      );
    }

    if (validationMessages.length) {
      toast.error(validationMessages[0]);
      return;
    }

    setSaving(true);

    try {
      await ensureSupabaseSession();
      logger.debug('Session verified for save');

      const primaryGalleryUrl =
        adImages.find((i) => i.is_primary)?.url || adImages[0]?.url || null;
      const primaryImageUrl = pickPrimaryImageUrl(adImages);
      const primaryVideoUrl = pickPrimaryVideoUrl(adImages);

      const prepareBusinessHoursForSave = (hours: UiBusinessHours): NormalizableBusinessHours => {
        const normalized: NormalizableBusinessHours = {};
        Object.entries(hours).forEach(([day, value]) => {
          if (!value) return;
          const key = day.toLowerCase() as FullDay;
          normalized[key] = value;
        });
        return normalized;
      };

      const updateData = {
        title: formData.title,
        description: formData.description,
        objective: formData.objective,
        cta_text: formData.cta_text || null,
        cta_url: formData.cta_url || null,
        services: formData.services,
        budget: formData.budget || null,
        audience_demographics: formData.audience_demographics || null,
        show_audience_label: formData.show_audience_label,
        business_hours: normalizeBusinessHours(
          prepareBusinessHoursForSave(formData.business_hours),
        ),
        social_links: formData.social_links,
        image_url: primaryImageUrl ?? primaryGalleryUrl ?? null,
        video_url: primaryVideoUrl ?? null,
        updated_at: new Date().toISOString(),
      };

      logger.debug('Updating ad');

      const { data: updateResult, error } = await (supabase.from('ads') as any)
        .update(updateData)
        .eq('id', id)
        .select();

      logger.debug('Ad update attempt completed', { success: !error });

      if (error) throw error;

      if (!updateResult || updateResult.length === 0) {
        throw new Error('No rows updated. You may not have permission to edit this ad.');
      }

      if (primaryGalleryUrl) {
        try {
          await (supabase.from('ad_images') as any).update({ is_primary: false }).eq('ad_id', id);

          await (supabase.from('ad_images') as any)
            .update({ is_primary: true })
            .eq('ad_id', id)
            .eq('image_url', primaryGalleryUrl);

          setAdImages((prev) =>
            prev.map((img) => ({
              ...img,
              is_primary: img.url === primaryGalleryUrl,
            })),
          );
        } catch (error) {
          logger.error('Failed to update gallery images', error);
          toast.error('Failed to update gallery images');
        }
      }

      toast.success('Ad updated successfully');
      navigate('/ads/manage');
    } catch (error: unknown) {
      logger.error('Error updating ad', error);
      const message = error instanceof Error ? error.message : 'Failed to update ad';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Edit Ad">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  if (!ad) {
    return (
      <DashboardLayout title="Edit Ad">
        <div className="text-center py-12">
          <h2 className="text-2xl font-bold mb-4">Ad not found</h2>
          <Button asChild>
            <Link to="/ads/manage">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Manage Ads
            </Link>
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Edit Ad"
      subtitle={`Edit your advertisement "${ad.title}"`}
      actions={
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/ads/manage">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Link>
          </Button>
          <Button onClick={handleSave} disabled={saving || isReadOnly}>
            <Save className="w-4 h-4 mr-2" />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Basic Information */}
        <Card>
          <CardHeader>
            <CardTitle>Basic Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="title">Title *</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => handleInputChange('title', e.target.value)}
                placeholder="Enter ad title"
                maxLength={AD_TITLE_MAX_LENGTH}
              />
              <p className="text-xs text-muted-foreground">
                {formData.title.length}/{AD_TITLE_MAX_LENGTH} characters
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="description">Description *</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                placeholder="Enter ad description"
                rows={4}
                maxLength={AD_DESCRIPTION_MAX_LENGTH}
              />
              <p className="text-xs text-muted-foreground">
                {formData.description.length}/{AD_DESCRIPTION_MAX_LENGTH} characters
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cta_text">Call to Action Text</Label>
                <Input
                  id="cta_text"
                  value={formData.cta_text}
                  onChange={(e) => handleInputChange('cta_text', e.target.value)}
                  placeholder="e.g., Learn More, Shop Now"
                />
              </div>

              <div>
                <Label htmlFor="cta_url">Call to Action URL</Label>
                <Input
                  id="cta_url"
                  type="url"
                  value={formData.cta_url}
                  onChange={(e) => handleInputChange('cta_url', e.target.value)}
                  placeholder="https://example.com"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Campaign Objective<InfoTip term="objective" /></Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {CAMPAIGN_OBJECTIVES.map((objective) => {
                  const isActive = formData.objective === objective.value;
                  return (
                    <Button
                      key={objective.value}
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      className="h-auto justify-start text-left"
                      onClick={() => handleInputChange('objective', objective.value)}
                    >
                      <div>
                        <p className="font-semibold">{objective.label}</p>
                        <p className="text-xs text-muted-foreground">{objective.description}</p>
                      </div>
                    </Button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Objectives help align templates, targeting, and publishing strategy.
              </p>
            </div>
          </CardContent>
        </Card>

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Rocket className="w-5 h-5 text-primary" />
                <span>Admin Publishing</span>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Select platforms and publish approved ads directly from this page.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {platformsLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading available platforms...
                </div>
              ) : renderablePlatforms.length ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {renderablePlatforms.map((platform) => {
                      const info = PLATFORM_DISPLAY_INFO[platform];
                      const checked = selectedPublishPlatforms.includes(platform);
                      return (
                        <label
                          key={platform}
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                            checked ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'
                          }`}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(value) =>
                              togglePlatformSelection(platform, value === true)
                            }
                            className="mt-1"
                          />
                          <div>
                            <p className="font-medium flex items-center gap-2">
                              <span>{info.icon}</span>
                              {info.label}
                            </p>
                            <p className="text-sm text-muted-foreground">{info.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <Accordion type="single" collapsible className="rounded-lg border">
                    {renderablePlatforms.map((platform) => {
                      const info = PLATFORM_DISPLAY_INFO[platform];
                      const config = savedPlatformConfigs[platform];
                      const hasConfig = !!config && Object.keys(config).length > 0;
                      return (
                        <AccordionItem value={`${platform}-config`} key={`${platform}-config`}>
                          <AccordionTrigger className="px-4">
                            <div className="flex w-full items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span>{info.icon}</span>
                                <span>{info.label} settings</span>
                              </div>
                              <Badge variant={hasConfig ? 'default' : 'secondary'}>
                                {hasConfig ? 'Configured' : 'Using defaults'}
                              </Badge>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent className="px-4 pb-4">
                            {renderPlatformConfigEditor(platform)}
                          </AccordionContent>
                        </AccordionItem>
                      );
                    })}
                  </Accordion>
                </>
              ) : (
                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  No publishing platforms are enabled. Update platform settings to publish ads.
                </div>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  {publishDisabledReason ?? 'Publishing sends this ad live on the selected platforms.'}
                </p>
                <Button
                  onClick={handleAdminPublish}
                  disabled={Boolean(publishDisabledReason) || publishLoading}
                >
                  {publishLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Publishing...
                    </>
                  ) : (
                    <>
                      <Rocket className="w-4 h-4 mr-2" />
                      Publish to Platforms
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Image Gallery */}
        <Card>
          <CardHeader>
            <CardTitle>Image Gallery</CardTitle>
          </CardHeader>
          <CardContent>
            <ImageGallery
              adId={id!}
              images={adImages}
              onImagesChange={handleImagesChange}
              maxImages={5}
            />
          </CardContent>
        </Card>

        {/* Services */}
        <Card>
          <CardHeader>
            <CardTitle>Services Offered</CardTitle>
          </CardHeader>
          <CardContent>
            <SuggestedTokenInput
              values={formData.services}
              onChange={(next) => handleInputChange('services', next)}
              suggestions={SERVICE_SUGGESTIONS}
              placeholder="Add a service or product"
              ariaLabel="Services offered"
            />
            <p className="text-xs text-muted-foreground mt-2">
              Press enter after each service to add it as a chip. These help align templates and
              targeting suggestions.
            </p>
          </CardContent>
        </Card>

        {/* Business Hours */}
        <Card>
          <CardHeader>
            <CardTitle>Business Hours</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {BUSINESS_DAYS.map((day) => {
                const details = formData.business_hours[day] ?? {
                  open: '',
                  close: '',
                  closed: day === 'Sunday',
                };
                const isClosed = Boolean(details.closed);
                return (
                  <div key={day} className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                    <div className="flex items-center justify-between w-full md:w-64">
                      <Label>{day}</Label>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Switch
                          checked={isClosed}
                          onCheckedChange={(checked) => handleBusinessDayClosed(day, checked)}
                          aria-label={`Mark ${day} as closed`}
                        />
                        <span>{isClosed ? 'Closed' : 'Open'}</span>
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-2 ${isClosed ? 'opacity-50 pointer-events-none' : ''}`}
                    >
                      <Input
                        type="time"
                        value={details.open || ''}
                        onChange={(e) => handleBusinessHours(day, 'open', e.target.value)}
                        className="w-32"
                        disabled={isClosed}
                      />
                      <span>to</span>
                      <Input
                        type="time"
                        value={details.close || ''}
                        onChange={(e) => handleBusinessHours(day, 'close', e.target.value)}
                        className="w-32"
                        disabled={isClosed}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Public audience label (opt-in) */}
        <Card>
          <CardHeader>
            <CardTitle>Show who this ad is popular with</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-start gap-3">
              <Switch
                id="show_audience_label"
                checked={formData.show_audience_label}
                onCheckedChange={(checked) =>
                  setFormData((prev) => ({ ...prev, show_audience_label: checked }))
                }
              />
              <Label htmlFor="show_audience_label" className="cursor-pointer leading-snug">
                Show a general age group on this ad&apos;s public page
              </Label>
            </div>
            {formData.show_audience_label && (
              <p className="rounded-md bg-muted p-3 text-sm">
                By turning this on, you agree that Adverteese may show a general age group, for
                example &quot;Popular with ages 25-34&quot;, on this ad&apos;s public page. It is
                based on group totals reported by your ad platforms. No personal details are
                shown. You can turn it off at any time.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Off by default. The label only appears once the ad has had enough results on a
              platform, and it can take several hours after your next save to show. It never
              names a group under 18.
            </p>
          </CardContent>
        </Card>

        {/* Social Links */}
        <Card>
          <CardHeader>
            <CardTitle>Social Media Links</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                'website',
                'phone',
                'email',
                'address',
                'facebook',
                'x',
                'instagram',
                'linkedin',
              ].map((platform) => (
                <div key={platform}>
                  <Label htmlFor={platform}>
                    {platform.charAt(0).toUpperCase() + platform.slice(1)}
                  </Label>
                  <Input
                    id={platform}
                    type={
                      platform === 'email'
                        ? 'email'
                        : platform === 'phone'
                          ? 'tel'
                          : platform === 'address'
                            ? 'text'
                            : 'url'
                    }
                    value={formData.social_links[platform] || ''}
                    onChange={(e) =>
                      handleInputChange('social_links', {
                        ...formData.social_links,
                        [platform]: e.target.value,
                      })
                    }
                    placeholder={
                      platform === 'website'
                        ? 'https://yourwebsite.com'
                        : platform === 'phone'
                          ? '+1 (555) 123-4567'
                          : platform === 'email'
                            ? 'contact@business.com'
                            : platform === 'address'
                              ? '123 Business St, City, State'
                              : `https://${platform === 'x' ? 'x' : platform}.com/yourprofile`
                    }
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {isReadOnly && (
          <Card>
            <CardContent className="text-center py-6">
              <p className="text-muted-foreground">
                {getReadOnlyReason() || 'You are in read-only mode and cannot edit ads.'}
              </p>
            </CardContent>
          </Card>
        )}

        <PublishProgressModal
          open={publishProgressOpen}
          adTitle={publishProgressAdTitle || formData.title || ad.title || 'Ad publish progress'}
          platformProgress={publishProgress.platformProgress}
          percentComplete={publishProgress.percentComplete}
          isRunning={publishProgress.isRunning}
          loading={publishProgress.loading}
          onClose={closePublishProgress}
          onViewDetails={() => navigateToPublishDetails(publishProgressAdId)}
        />
      </div>
    </DashboardLayout>
  );
};

export default EditAd;

