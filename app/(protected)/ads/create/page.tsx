'use client';

import { InfoTip } from '@/components/ui/info-tip';
import Image from 'next/image';

/**
 * How it works: Renders the ad creation workflow, integrates subscription and Supabase
 * data, and now supports selecting structured templates that prefill the form while
 * tracking provenance via template IDs and queued media previews.
 * How to run: Navigate to /ads/create in the app. Requires Supabase credentials and the
 * ads.template_id column. Tests cover template selection behaviour via `npm test`.
 * Assumptions: Supabase tables (ads, ad_images, ad_categories, platform_configurations)
 * exist and the user is authenticated. Template previews are safe to embed via <video>.
 * Limits: Template catalog is static; media queuing is preview-only and does not upload
 * the referenced assets automatically.
 */
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { CAMPAIGN_OBJECTIVES, type CampaignObjective } from '@/constants/campaignObjectives';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AspectRatio } from '@/components/ui/aspect-ratio';
import { ImageGallery, type GalleryMedia } from '@/components/ads/ImageGallery';
import { PlatformPublishingSelector } from '@/components/ads/PlatformPublishingSelector';
import { PublishProgressModal } from '@/components/ads/PublishProgressModal';
import { SuggestedTokenInput, TokenSuggestion } from '@/components/ads/inputs/SuggestedTokenInput';
import { formatTokens, tokenizeValue, sanitizeToken } from '@/components/ads/inputs/tokenHelpers';
import {
  validateAdDataForPlatforms,
  PlatformKey,
  PLATFORM_REQUIREMENTS,
} from '@/components/ads/PlatformAdapters';
import {
  ALL_PLATFORM_IDS as ALL_PLATFORMS,
  META_LINKED_PLATFORMS,
  META_PRIMARY_PLATFORM,
} from '@/constants/platforms';
import { usePlatformAvailability } from '@/hooks/usePlatformAvailability';
import { useSocialConnections } from '@/hooks/useSocialConnections';
import { usePublishProgress } from '@/hooks/usePublishProgress';
import {
  applyTemplate,
  getTemplateById,
  getTemplateMediaAssets,
  listTemplateCatalog,
  TemplateCatalogItem,
  TemplateMediaAsset,
  TemplateMediaResolutionSource,
} from '@/utils/templateCatalog';
import { listTemplatesByKind as listMediaTemplatesByKind } from '@/components/ads/media-templates/templateRegistry';
import type {
  BackgroundFit,
  BackgroundPosition,
  MediaTemplateDefinition,
  MediaTemplateFormat,
  MediaTemplateInput,
} from '@/components/ads/media-templates/types';
import { ImageTemplatePreview } from '@/components/ads/media-templates/ImageTemplatePreview';
import { getPreviewSizing } from '@/components/ads/media-templates/previewSizing';
import { toPng } from 'html-to-image';
import {
  Save,
  Eye,
  Send,
  Sparkles,
  Globe,
  Phone,
  Mail,
  MapPin,
  Facebook,
  Instagram,
  Linkedin,
  Rocket,
  Crown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Check,
  ChevronsUpDown,
  CalendarClock,
} from 'lucide-react';
import { XLogo } from '@/components/ui/X';
import { toast } from 'sonner';
import { Link, useNavigate } from '@/lib/navigation';
import logger from '@/lib/logger';
import { normalizeBusinessHours } from '@/utils/normalizeBusinessHours';
import type { PolicyViolation } from '@/utils/policyLint';
import { buildMediaMetadata } from '@/utils/mediaMetadata';
import {
  AD_TITLE_MAX_LENGTH,
  AD_DESCRIPTION_MAX_LENGTH,
  truncateAtWordBoundary,
} from '@/constants/adCopyLimits';
import { isConnectedAccountBillingEnabled } from '@/lib/featureFlags';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import type { AppProtectedAdsCreatePageAdMedia as AdMedia, AppProtectedAdsCreatePageCategory as Category, AppProtectedAdsCreatePagePlatformSection as PlatformSection, AppProtectedAdsCreatePagePlatformConfig as PlatformConfig, AppProtectedAdsCreatePageTikTokCampaignNameCheckState as TikTokCampaignNameCheckState, AppProtectedAdsCreatePageScheduleWindow as ScheduleWindow, AppProtectedAdsCreatePageTargetingFieldType as TargetingFieldType, AppProtectedAdsCreatePagePlatformTargetingField as PlatformTargetingField, AppProtectedAdsCreatePageLocationTokenMeta as LocationTokenMeta, AppProtectedAdsCreatePagePlacementOption as PlacementOption, AppProtectedAdsCreatePageDay as Day, AppProtectedAdsCreatePageBusinessHour as BusinessHour, AppProtectedAdsCreatePageBusinessHours as BusinessHours, AppProtectedAdsCreatePageBusinessHourField as BusinessHourField, AppProtectedAdsCreatePageAIGenerationResult as AIGenerationResult, AppProtectedAdsCreatePageAdFormData as AdFormData } from '@/types/pages/protected-ads';

const META_COMBINED_PLACEMENT_VALUE = 'meta_reels_stories_feed_combo';

const normalizeMetaSelection = (platforms: PlatformKey[]): PlatformKey[] => {
  const set = new Set(platforms);
  const hasLinked = META_LINKED_PLATFORMS.some((platform) => set.has(platform));

  if (hasLinked) {
    set.add(META_PRIMARY_PLATFORM);
  }

  if (set.has(META_PRIMARY_PLATFORM)) {
    META_LINKED_PLATFORMS.forEach((platform) => set.add(platform));
  } else {
    META_LINKED_PLATFORMS.forEach((platform) => set.delete(platform));
  }

  return ALL_PLATFORMS.filter((platform) => set.has(platform));
};

const collapseMetaPlatforms = (platforms: PlatformKey[]): PlatformKey[] => {
  const set = new Set(platforms);
  const hasMeta =
    set.has(META_PRIMARY_PLATFORM) ||
    META_LINKED_PLATFORMS.some((platform) => set.has(platform));

  return ALL_PLATFORMS.filter((platform) => {
    if (platform === META_PRIMARY_PLATFORM) {
      return hasMeta;
    }
    if (META_LINKED_PLATFORMS.includes(platform)) {
      return false;
    }
    return set.has(platform);
  });
};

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

const getNextMinuteDateTimeLocalValue = (): string => {
  const nextMinute = new Date();
  nextMinute.setSeconds(0, 0);
  nextMinute.setMinutes(nextMinute.getMinutes() + 1);
  return toDateTimeLocalValue(nextMinute);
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

const parseBudgetValue = (value?: string | number | null): number => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = Number(value.replace(/[^\d.]/g, ''));
    if (Number.isFinite(normalized)) {
      return normalized;
    }
  }
  return 0;
};

const PLATFORM_FIELD_LABELS: Record<string, string> = {
  title: 'Headline / title',
  description: 'Primary description',
  ctaUrl: 'Call-to-action URL',
  ctaText: 'Call-to-action text',
  imageUrl: 'Primary image asset',
  videoUrl: 'Primary video asset',
};

const PLATFORM_TARGETING_FIELDS: Record<PlatformKey, PlatformTargetingField[]> = {
  google_ads: [
    {
      key: 'locations',
      label: 'Target locations',
      type: 'textarea',
      required: true,
      placeholder: 'United States, Canada',
      helper:
        'Comma separate each country, state, or city you want to target. Type your own or pick from suggestions.',
    },
    {
      key: 'keywords',
      label: 'Keyword themes',
      type: 'textarea',
      required: true,
      placeholder: 'digital marketing agency, seo services',
      helper: 'Provide primary keyword themes to seed Google Ads campaign targeting.',
    },
  ],
  facebook_ads: [
    {
      key: 'minAge',
      label: 'Minimum age',
      type: 'number',
      required: true,
      min: 13,
      max: 65,
      helper: 'Facebook requires a minimum age of 13 for ad audiences.',
    },
    {
      key: 'maxAge',
      label: 'Maximum age',
      type: 'number',
      required: true,
      min: 18,
      max: 65,
      helper: 'Set the upper bound for your audience. 65 is treated as 65+.',
    },
    {
      key: 'locations',
      label: 'Target locations',
      type: 'textarea',
      required: true,
      placeholder: 'California, United States',
      helper:
        'List countries, regions, or cities separated by commas. Type your own or pick from suggestions.',
    },
    {
      key: 'interests',
      label: 'Audience interests',
      type: 'textarea',
      required: true,
      placeholder: 'Marketing, Entrepreneurship, Small business',
      helper:
        'Comma separate interests that match your buyer persona. Add custom ideas or select suggestions.',
    },
    {
      key: 'gender',
      label: 'Audience gender',
      type: 'select',
      required: false,
      options: [
        { label: 'All genders', value: 'all' },
        { label: 'Male', value: 'male' },
        { label: 'Female', value: 'female' },
      ],
    },
  ],
  instagram_ads: [
    {
      key: 'minAge',
      label: 'Minimum age',
      type: 'number',
      required: true,
      min: 13,
      max: 65,
      helper: 'Instagram inherits Facebook targeting rules with a minimum age of 13.',
    },
    {
      key: 'maxAge',
      label: 'Maximum age',
      type: 'number',
      required: true,
      min: 18,
      max: 65,
      helper: 'Set the upper age span for your Instagram audience.',
    },
    {
      key: 'locations',
      label: 'Target locations',
      type: 'textarea',
      required: true,
      placeholder: 'Canada, United Kingdom',
      helper:
        'Comma separate the locations you want to reach. Type your own or pick from suggestions.',
    },
    {
      key: 'interests',
      label: 'Audience interests',
      type: 'textarea',
      required: true,
      placeholder: 'Fashion, Lifestyle, Travel',
      helper:
        'List interests to help Facebook Ads Manager build the target audience. Add custom topics or use suggestions.',
    },
    {
      key: 'gender',
      label: 'Audience gender',
      type: 'select',
      required: false,
      options: [
        { label: 'All genders', value: 'all' },
        { label: 'Male', value: 'male' },
        { label: 'Female', value: 'female' },
      ],
    },
  ],
  tiktok_ads: [
    {
      key: 'minAge',
      label: 'Minimum age',
      type: 'number',
      required: true,
      min: 13,
      max: 55,
      helper: 'TikTok audience targeting starts at age 13.',
    },
    {
      key: 'maxAge',
      label: 'Maximum age',
      type: 'number',
      required: true,
      min: 18,
      max: 55,
      helper: 'TikTok supports age ranges up to 55+.',
    },
    {
      key: 'locations',
      label: 'Target markets',
      type: 'textarea',
      required: true,
      placeholder: 'United States, Australia',
      helper:
        'Comma separate the countries or regions to include. Type your own or pick from suggestions.',
    },
    {
      key: 'interests',
      label: 'Audience interests',
      type: 'textarea',
      required: true,
      placeholder: 'Ecommerce, Tech gadgets',
      helper:
        'List high-level interests to guide TikTok Ads delivery. Add custom themes or select suggestions.',
    },
    {
      key: 'frequencyCap',
      label: 'Frequency cap (impressions)',
      type: 'number',
      required: false,
      min: 1,
      max: 20,
      helper:
        'Optional. Max impressions per user inside the selected frequency window.',
    },
    {
      key: 'frequencySchedule',
      label: 'Frequency window (days)',
      type: 'number',
      required: false,
      min: 1,
      max: 30,
      helper:
        'Optional. Number of days for the TikTok frequency cap window.',
    },
  ],
  youtube_ads: [
    {
      key: 'locations',
      label: 'Target locations',
      type: 'textarea',
      required: true,
      placeholder: 'United States, Canada',
      helper:
        'List the regions you want to reach. Type your own or pick from suggestions. Google Ads defaults to all countries if omitted.',
    },
    {
      key: 'keywords',
      label: 'Topics / keywords',
      type: 'textarea',
      required: true,
      placeholder: 'digital marketing tips, small business marketing',
      helper: 'Provide relevant topics or keywords to align YouTube placements.',
    },
  ],
};

const COMMON_LOCATION_SUGGESTIONS: TokenSuggestion[] = [
  {value: 'New York City'},
  {value: 'Los Angeles'},
  {value: 'Chicago'},
  {value: 'San Francisco Bay Area'},
  {value: 'Austin'},
  {value: 'London'},
  {value: 'Manchester'},
  {value: 'Berlin'},
  {value: 'Munich'},
  {value: 'Paris'},
  {value: 'Madrid'},
  {value: 'Barcelona'},
  {value: 'Rome'},
  {value: 'Milan'},
  {value: 'Toronto'},
  {value: 'Vancouver'},
  {value: 'Sydney'},
  {value: 'Melbourne'},
  {value: 'Dubai'},
  {value: 'Abu Dhabi'},
  {value: 'Nairobi'},
  {value: 'Lagos'},
];

const META_LOCATION_SUGGESTIONS: TokenSuggestion[] = [
  ...COMMON_LOCATION_SUGGESTIONS,
  { value: 'California, United States', description: 'State · United States' },
  { value: 'Texas, United States', description: 'State · United States' },
  { value: 'New York, United States', description: 'State · United States' },
  { value: 'London, United Kingdom', description: 'City · United Kingdom' },
  { value: 'Manchester, United Kingdom', description: 'City · United Kingdom' },
  { value: 'Toronto, Canada', description: 'City · Canada' },
  { value: 'Vancouver, Canada', description: 'City · Canada' },
  { value: 'Lagos, Nigeria', description: 'City · Nigeria' },
  { value: 'Abuja, Nigeria', description: 'City · Nigeria' },
  { value: 'Nairobi, Kenya', description: 'City · Kenya' },
  { value: 'Accra, Ghana', description: 'City · Ghana' },
];

const APAC_LOCATION_SUGGESTIONS: TokenSuggestion[] = [
  ...COMMON_LOCATION_SUGGESTIONS,
  { value: 'Philippines' },
  { value: 'Malaysia' },
  { value: 'Indonesia' },
  { value: 'Thailand' },
  { value: 'Vietnam' },
  { value: 'Japan' },
  { value: 'South Korea' },
  { value: 'Hong Kong' },
];

const APPROVED_LOCATION_SUGGESTIONS: Record<PlatformKey, TokenSuggestion[]> = {
  google_ads: [
    ...COMMON_LOCATION_SUGGESTIONS,
    { value: 'United States - English', description: 'Language targeted location' },
    { value: 'Europe (EEA)', description: 'Regional bundle' },
  ],
  facebook_ads: META_LOCATION_SUGGESTIONS,
  instagram_ads: META_LOCATION_SUGGESTIONS,
  tiktok_ads: [
    ...APAC_LOCATION_SUGGESTIONS,
    { value: 'Brazil' },
    { value: 'Mexico' },
    { value: 'Saudi Arabia' },
  ],
  youtube_ads: [
    ...COMMON_LOCATION_SUGGESTIONS,
    { value: 'California, United States', description: 'State · United States' },
    { value: 'Illinois, United States', description: 'State · United States' },
    { value: 'Quebec, Canada', description: 'Province · Canada' },
  ],
};

const buildLocationKeys = (value: string): Set<string> => {
  const keys = new Set<string>();
  const sanitized = sanitizeToken(value);
  if (!sanitized) return keys;
  const lower = sanitized.toLowerCase();
  keys.add(lower);
  const compact = lower.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (compact && compact !== lower) {
    keys.add(compact);
  }
  const squashed = (compact || lower).replace(/\s+/g, '');
  if (squashed) {
    keys.add(squashed);
  }
  const tokens = (compact || lower)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length > 1) {
    const initials = tokens.map((token) => token[0]).join('');
    if (initials.length >= 2) {
      keys.add(initials);
    }
  } else if (tokens.length === 1 && tokens[0].length <= 3) {
    keys.add(tokens[0]);
  }
  return keys;
};

const classifyLocationToken = (value: string): LocationTokenMeta | null => {
  const sanitized = sanitizeToken(value);
  if (!sanitized) return null;
  const parts = sanitized
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const keys = buildLocationKeys(sanitized);
  if (!keys.size) return null;
  if (parts.length >= 2) {
    const parentRaw = parts[parts.length - 1];
    const parentKeys = buildLocationKeys(parentRaw);
    if (parentKeys.size) {
      return {
        type: 'city',
        keys,
        parentKeys,
      };
    }
  }
  return {
    type: 'country',
    keys,
  };
};

const shareAnyLocationKey = (a?: Set<string>, b?: Set<string>) => {
  if (!a || !b) return false;
  for (const key of a) {
    if (b.has(key)) return true;
  }
  return false;
};

const enforceLocationTokenValue = (rawValue: string, previousValue?: string) => {
  const tokens = tokenizeValue(rawValue);
  if (!tokens.length) {
    return { nextValue: '', conflict: null as { incoming: string; existing: string } | null };
  }
  const accepted: string[] = [];
  const metas: LocationTokenMeta[] = [];
  let conflict: { incoming: string; existing: string } | null = null;

  tokens.forEach((token) => {
    const meta = classifyLocationToken(token);
    if (!meta) return;
    const conflictIndex = metas.findIndex((existingMeta) => {
      if (meta.type === 'city' && existingMeta.type === 'country') {
        return shareAnyLocationKey(meta.parentKeys, existingMeta.keys);
      }
      if (meta.type === 'country' && existingMeta.type === 'city') {
        return shareAnyLocationKey(existingMeta.parentKeys, meta.keys);
      }
      if (meta.type === 'city' && existingMeta.type === 'city') {
        return shareAnyLocationKey(meta.parentKeys, existingMeta.parentKeys);
      }
      return false;
    });
    if (conflictIndex !== -1) {
      conflict = { incoming: token, existing: accepted[conflictIndex] };
      return;
    }
    accepted.push(token);
    metas.push(meta);
  });

  return {
    nextValue: formatTokens(accepted),
    conflict,
  };
};

const META_INTEREST_SUGGESTIONS: TokenSuggestion[] = [
  { value: 'Digital marketing', description: 'Business & industry' },
  { value: 'Entrepreneurship', description: 'Business & industry' },
  { value: 'Small business owners', description: 'Business & industry' },
  { value: 'E-commerce', description: 'Shopping & fashion' },
  { value: 'Startup company', description: 'Business & industry' },
  { value: 'Social media marketing', description: 'Business & industry' },
  { value: 'Online advertising', description: 'Business & industry' },
  { value: 'Content marketing', description: 'Business & industry' },
  { value: 'Marketing strategy', description: 'Business & industry' },
  { value: 'Business technology', description: 'Technology' },
  { value: 'Remote work', description: 'Business & industry' },
  { value: 'Financial services', description: 'Financial services' },
  { value: 'Real estate investing', description: 'Financial services' },
];

const TIKTOK_INTEREST_SUGGESTIONS: TokenSuggestion[] = [
  { value: 'Beauty & skincare', description: 'Beauty & personal care' },
  { value: 'Fashion trends', description: 'Style & fashion' },
  { value: 'Tech gadgets', description: 'Consumer electronics' },
  { value: 'Gaming culture', description: 'Games' },
  { value: 'Health & wellness', description: 'Lifestyle' },
  { value: 'Fitness motivation', description: 'Lifestyle' },
  { value: 'Foodies', description: 'Food & beverage' },
  { value: 'Travel inspiration', description: 'Travel' },
  { value: 'Home décor', description: 'Home & living' },
  { value: 'Parents & family', description: 'Family & parenting' },
];

const AUDIENCE_INTEREST_SUGGESTIONS: Partial<Record<PlatformKey, TokenSuggestion[]>> = {
  facebook_ads: META_INTEREST_SUGGESTIONS,
  instagram_ads: META_INTEREST_SUGGESTIONS,
  tiktok_ads: TIKTOK_INTEREST_SUGGESTIONS,
};

const PLATFORM_SCHEDULE_GUIDELINES: Record<PlatformKey, string> = {
  google_ads: 'Google Ads requires start dates in the future and supports campaign end dates.',
  facebook_ads:
    'Meta campaigns can start immediately or later; set both start and end for review clarity.',
  instagram_ads:
    'Instagram follows Meta scheduling rules—submit a future start and definite end date.',
  tiktok_ads:
    'TikTok recommends scheduling campaigns at least 24 hours in advance with a clear end date.',
  youtube_ads:
    'YouTube (via Google Ads) needs future start times; end dates help control spend windows.',
};

const DEFAULT_PLATFORM_PLACEMENTS: Partial<Record<PlatformKey, string>> = {
  google_ads: 'search,display,video',
  facebook_ads:
    'facebook_feed,facebook_marketplace,facebook_reels,facebook_right_column,facebook_instream_video,facebook_search,facebook_instant_article,meta_reels_stories_feed_combo',
  instagram_ads:
    'instagram_feed,instagram_story,instagram_reels,instagram_explore,meta_reels_stories_feed_combo',
  tiktok_ads: 'in_feed,topview,stories',
  youtube_ads: 'skippable,non_skippable,bumper',
};

const placementOptions: Record<PlatformKey, PlacementOption[]> = {
  google_ads: [
    { label: 'Search (Text Ads)', value: 'search' },
    { label: 'Display Network', value: 'display' },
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
    {
      label: 'IG+FB Video – Reels/Stories/Feed',
      value: META_COMBINED_PLACEMENT_VALUE,
      description:
        'Instagram Reels/Stories/Feed plus Facebook Feed, Reels, Stories, In-Stream, Marketplace',
    },
  ],
  instagram_ads: [
    { label: 'Instagram Feed', value: 'instagram_feed' },
    { label: 'Instagram Stories', value: 'instagram_story' },
    { label: 'Instagram Reels', value: 'instagram_reels' },
    { label: 'Instagram Explore', value: 'instagram_explore' },
    {
      label: 'IG+FB Video – Reels/Stories/Feed',
      value: META_COMBINED_PLACEMENT_VALUE,
      description:
        'Instagram Reels/Stories/Feed plus Facebook Feed, Reels, Stories, In-Stream, Marketplace',
    },
  ],
  tiktok_ads: [
    { label: 'In-Feed Ads', value: 'in_feed' },
    { label: 'TopView', value: 'topview' },
    { label: 'Stories', value: 'stories' },
  ],
  youtube_ads: [
    { label: 'Skippable In-Stream', value: 'skippable' },
    { label: 'Non-skippable In-Stream', value: 'non_skippable' },
    { label: 'Bumper Ads', value: 'bumper' },
  ],
};

const PLACEMENT_LABELS: Record<string, string> = Object.values(placementOptions)
  .flat()
  .reduce<Record<string, string>>((acc, option) => {
    acc[option.value] = option.label;
    return acc;
  }, {});

const LEGACY_PLACEMENT_ALIASES: Record<string, string[]> = {
  facebook_video_feeds: ['facebook_reels'],
  video_feeds: ['facebook_reels'],
  meta_reels_video: ['facebook_reels', 'facebook_instream_video'],
  instagram_stories: ['instagram_story'],
};

const MAX_TEMPLATE_FILE_BYTES = 4 * 1024 * 1024;

const BACKGROUND_FIT_OPTIONS: { value: BackgroundFit; label: string }[] = [
  { value: 'cover', label: 'Cover (fill frame)' },
  { value: 'contain', label: 'Contain (show entire image)' },
];

const BACKGROUND_POSITION_OPTIONS: { value: BackgroundPosition; label: string }[] = [
  { value: 'center', label: 'Center' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

const formatLabels: Record<MediaTemplateFormat, string> = {
  'square-image': 'Square · 1:1',
  'vertical-image': 'Vertical · 4:5',
  'landscape-image': 'Landscape · 16:9',
};

const availableImageFormats: MediaTemplateFormat[] = [
  'square-image',
  'vertical-image',
  'landscape-image',
];

const getPrimaryMediaUrl = (items: AdMedia[]): string | null => {
  if (items.length === 0) return null;
  const ordered = [...items].sort((a, b) => a.display_order - b.display_order);
  const primaryImage = ordered.find((item) => item.type === 'image' && item.is_primary);
  if (primaryImage) return primaryImage.url;
  const firstImage = ordered.find((item) => item.type === 'image');
  if (firstImage) return firstImage.url;
  return ordered[0]?.url ?? null;
};

const getPrimaryVideoUrl = (items: AdMedia[]): string | null => {
  if (items.length === 0) return null;
  const ordered = [...items].sort((a, b) => a.display_order - b.display_order);
  const primaryVideo = ordered.find((item) => item.type === 'video' && item.is_primary);
  if (primaryVideo) return primaryVideo.url;
  const firstVideo = ordered.find((item) => item.type === 'video');
  return firstVideo?.url ?? null;
};

const selectPreviewMedia = (items: AdMedia[]): AdMedia | null => {
  if (items.length === 0) return null;
  const ordered = [...items].sort((a, b) => a.display_order - b.display_order);
  return ordered.find((item) => item.is_primary) ?? ordered[0] ?? null;
};

/**
 * Normalize gallery ordering so display_order is sequential and only one item is primary.
 * This keeps downstream DB persistence logic deterministic even after local edits.
 */
const normalizeMediaOrdering = (items: AdMedia[]): AdMedia[] => {
  let primaryFound = false;
  const normalized = items.map((item, index) => {
    const isPrimary = !primaryFound && Boolean(item.is_primary);
    if (isPrimary) {
      primaryFound = true;
    }
    return {
      ...item,
      display_order: index,
      is_primary: isPrimary,
    };
  });

  if (!primaryFound && normalized.length > 0) {
    normalized[0] = { ...normalized[0], is_primary: true };
  }

  return normalized;
};

/**
 * Remove any media items that originated from templates while preserving user uploads.
 */
const stripTemplateDerivedMedia = (media: AdMedia[]): AdMedia[] =>
  media.filter((item) => !item.templateId && !item.templateAssetId);

const mapTemplateAssetsToGalleryMedia = (
  templateId: string,
  assets: TemplateMediaAsset[],
  hasExistingPrimary: boolean,
): AdMedia[] =>
  assets.map((asset, index) => {
    const bucket = asset.type === 'video' ? 'ad-videos' : 'ad-images';
    const shouldBePrimary = !hasExistingPrimary && index === 0;
    return {
      url: asset.url,
      image_url: asset.url,
      display_order: index,
      is_primary: shouldBePrimary,
      type: asset.type,
      bucket,
      source: asset.source,
      templateId,
      templateAssetId: asset.id,
    };
  });

const dataUrlToBlob = (dataUrl: string): Blob => {
  const [header, body] = dataUrl.split(',');
  const mimeMatch = /data:(.*?);base64/iu.exec(header);
  const mimeType = mimeMatch?.[1] ?? 'image/png';
  const binary = atob(body);
  const length = binary.length;
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
};
const CreateAd = () => {
  const { user, userProfile } = useAuth();
  const { subscriptionStatus, canEditAds, getReadOnlyReason, canCreateAd } =
    useSubscriptionStatus();
  const navigate = useNavigate();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [initialDataLoading, setInitialDataLoading] = useState(true);
  const [initialDataError, setInitialDataError] = useState<string | null>(null);
  const [templateCatalog, setTemplateCatalog] = useState<TemplateCatalogItem[]>([]);
  const [templateMediaQueue, setTemplateMediaQueue] = useState<TemplateMediaAsset[]>([]);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [templateMediaLoadingId, setTemplateMediaLoadingId] = useState<string | null>(null);
  const [templateMediaState, setTemplateMediaState] = useState<
    Record<string, { source: TemplateMediaResolutionSource | null; errorMessage?: string }>
  >({});
  const [mediaTemplateBrandColor, setMediaTemplateBrandColor] = useState('#1d4ed8');
  const [mediaTemplateFormat, setMediaTemplateFormat] = useState<MediaTemplateFormat>('square-image');
  const [mediaTemplateTextColor, setMediaTemplateTextColor] = useState('#ffffff');
  const [mediaTemplateBackgroundFit, setMediaTemplateBackgroundFit] =
    useState<BackgroundFit>('cover');
  const [mediaTemplateBackgroundPosition, setMediaTemplateBackgroundPosition] =
    useState<BackgroundPosition>('center');
  const [mediaTemplateHeroDataUrl, setMediaTemplateHeroDataUrl] = useState<string | null>(null);
  const [mediaTemplateLogoDataUrl, setMediaTemplateLogoDataUrl] = useState<string | null>(null);
  const [mediaTemplateLoading, setMediaTemplateLoading] = useState<Record<string, boolean>>({});
  const imageTemplateRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const templateMediaRequestRef = useRef(0);

  const [selectedPlatforms, setSelectedPlatformsState] = useState<PlatformKey[]>([]);
  const [platformConfigs, setPlatformConfigs] = useState<Record<PlatformKey, PlatformConfig>>(
    {} as Record<PlatformKey, PlatformConfig>,
  );
  const [placementPopoverOpen, setPlacementPopoverOpen] = useState<
    Partial<Record<PlatformKey, boolean>>
  >({});
  const {
    enabledPlatforms,
    platformBudgetLimits,
    loading: platformAvailabilityLoading,
  } = usePlatformAvailability();
  const {
    connectedPlatforms,
    isConnected: isPlatformConnected,
    getDefaultConnection,
    loading: socialConnectionsLoading,
  } = useSocialConnections();
  const [tiktokCampaignNameStatus, setTikTokCampaignNameStatus] =
    useState<TikTokCampaignNameCheckState>({ state: 'idle' });
  const tiktokCampaignNameCheckRef = useRef(0);
  const [publishProgressOpen, setPublishProgressOpen] = useState(false);
  const [publishProgressAdId, setPublishProgressAdId] = useState<string | null>(null);
  const [publishProgressAdTitle, setPublishProgressAdTitle] = useState('');
  const [publishProgressPlatforms, setPublishProgressPlatforms] = useState<PlatformKey[]>([]);
  const [currentDateTimeMin, setCurrentDateTimeMin] = useState<string>(() =>
    getNextMinuteDateTimeLocalValue(),
  );
  const scheduleRangeAnchorDate = useMemo(() => {
    const anchor = new Date();
    anchor.setHours(0, 0, 0, 0);
    return anchor;
  }, []);
  const publishProgress = usePublishProgress({
    adId: publishProgressAdId,
    platforms: publishProgressPlatforms,
    enabled: publishProgressOpen && Boolean(publishProgressAdId),
  });

  useEffect(() => {
    const syncMinimum = () => {
      setCurrentDateTimeMin(getNextMinuteDateTimeLocalValue());
    };

    syncMinimum();

    let intervalId: number | undefined;
    const now = new Date();
    const millisecondsUntilNextMinute =
      (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
    const timeoutId = window.setTimeout(() => {
      syncMinimum();
      intervalId = window.setInterval(syncMinimum, 60 * 1000);
    }, Math.max(0, millisecondsUntilNextMinute));

    return () => {
      window.clearTimeout(timeoutId);
      if (typeof intervalId === 'number') {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  const getScheduleSummary = useCallback(() => {
    const parseDate = (value?: string) => {
      if (!value || value.trim().length === 0) return null;
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const windows: ScheduleWindow[] = selectedPlatforms.map((platform) => {
      const config = platformConfigs[platform] as PlatformConfig | undefined;
      const start = parseDate(config?.startDate);
      const end = parseDate(config?.endDate);
      return { platform, start, end };
    });

    const validStarts = windows
      .map((window) => window.start)
      .filter((date): date is Date => date instanceof Date);
    const validEnds = windows
      .map((window) => window.end)
      .filter((date): date is Date => date instanceof Date);

    const earliestStart =
      validStarts.length > 0
        ? new Date(Math.min(...validStarts.map((date) => date.getTime())))
        : null;
    const latestEnd =
      validEnds.length > 0
        ? new Date(Math.max(...validEnds.map((date) => date.getTime())))
        : null;

    const durationDays =
      earliestStart && latestEnd
        ? Math.max(
            1,
            Math.ceil((latestEnd.getTime() - earliestStart.getTime()) / (1000 * 60 * 60 * 24)),
          )
        : null;

    return { windows, earliestStart, latestEnd, durationDays };
  }, [platformConfigs, selectedPlatforms]);

  const updateSelectedPlatforms = useCallback(
    (next: PlatformKey[] | ((prev: PlatformKey[]) => PlatformKey[])) => {
      if (typeof next === 'function') {
        setSelectedPlatformsState((prev) =>
          normalizeMetaSelection((next as (prev: PlatformKey[]) => PlatformKey[])(prev)),
        );
        return;
      }
      setSelectedPlatformsState(normalizeMetaSelection(next));
    },
    [],
  );
  const [formData, setFormData] = useState<AdFormData>({
    title: '',
    description: '',
    category_id: '',
    objective: 'awareness',
    cta_text: 'Learn More',
    cta_url: '',
    media: [] as AdMedia[],
    budget: 0,
    audience_demographics: '',
    business_hours: {
      mon: { open: '09:00', close: '17:00', closed: false },
      tue: { open: '09:00', close: '17:00', closed: false },
      wed: { open: '09:00', close: '17:00', closed: false },
      thu: { open: '09:00', close: '17:00', closed: false },
      fri: { open: '09:00', close: '17:00', closed: false },
      sat: { open: '10:00', close: '14:00', closed: false },
      sun: { open: '10:00', close: '14:00', closed: true },
    },
    services: '',
    social_links: {
      website: '',
      facebook: '',
      x: '',
      instagram: '',
      linkedin: '',
      phone: '',
      email: '',
      address: '',
    },
  });
  const mediaImageTemplates = useMemo(() => listMediaTemplatesByKind('image'), []);
  const primaryMedia = useMemo(
    () => selectPreviewMedia(Array.isArray(formData.media) ? formData.media : []),
    [formData.media],
  );
  const mediaTemplateInputs: MediaTemplateInput = useMemo(
    () => ({
      adName: formData.title || 'Your Brand',
      primaryText:
        formData.description ||
        'Craft a memorable story with vibrant visuals tailored to your campaign.',
      ctaText: formData.cta_text || 'Learn more',
      brandColor: mediaTemplateBrandColor || '#1d4ed8',
      textColor: mediaTemplateTextColor || '#ffffff',
      backgroundFit: mediaTemplateBackgroundFit,
      backgroundPosition: mediaTemplateBackgroundPosition,
      backgroundImageDataUrl:
        mediaTemplateHeroDataUrl ??
        (primaryMedia && primaryMedia.type === 'image' ? primaryMedia.url : undefined),
      logoDataUrl: mediaTemplateLogoDataUrl ?? undefined,
    }),
    [
      formData.cta_text,
      formData.description,
      formData.title,
      mediaTemplateBackgroundFit,
      mediaTemplateBackgroundPosition,
      mediaTemplateBrandColor,
      mediaTemplateHeroDataUrl,
      mediaTemplateLogoDataUrl,
      mediaTemplateTextColor,
      primaryMedia,
    ],
  );
  const scheduleSummary = useMemo(() => getScheduleSummary(), [getScheduleSummary]);
  const publishDurationDays = scheduleSummary.durationDays;
  const dailyBudgetValue = useMemo(() => parseBudgetValue(formData.budget), [formData.budget]);
  const platformDailyBudgets = useMemo<Partial<Record<PlatformKey, number>>>(() => {
    const fallbackBudget = parseBudgetValue(formData.budget);
    const budgets: Partial<Record<PlatformKey, number>> = {};
    selectedPlatforms.forEach((platform) => {
      const rawBudget = platformConfigs[platform]?.budget ?? null;
      const parsedBudget = parseBudgetValue(rawBudget);
      const resolvedBudget = parsedBudget > 0 ? parsedBudget : fallbackBudget;
      if (resolvedBudget > 0) {
        budgets[platform] = resolvedBudget;
      }
    });
    return budgets;
  }, [formData.budget, platformConfigs, selectedPlatforms]);
  const totalDailyBudget = useMemo(() => {
    const resolvedBudgets = Object.values(platformDailyBudgets).filter(
      (value): value is number => typeof value === 'number' && Number.isFinite(value),
    );
    if (resolvedBudgets.length === 0) {
      return 0;
    }
    return resolvedBudgets.reduce((sum, value) => sum + value, 0);
  }, [platformDailyBudgets]);
  const publishRequirementsMissing = !publishDurationDays || totalDailyBudget <= 0;
  const connectedBillingEnabled = isConnectedAccountBillingEnabled();
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive || isAdmin,
  });
  const requireConnectedAccountsForPublishing = publishingBillingMode !== 'platform_wallet';
  const selectedPlatformBillingIssues = useMemo(() => {
    if (!connectedBillingEnabled || !requireConnectedAccountsForPublishing) return [];
    return selectedPlatforms
      .map((platform) => {
        const account = getDefaultConnection(platform);
        if (!account || account.status !== 'connected') {
          return { platform, reason: 'missing_connection' as const };
        }
        if (account.billingStatus !== 'verified') {
          return { platform, reason: 'billing_not_verified' as const };
        }
        return null;
      })
      .filter(
        (
          issue,
        ): issue is {
          platform: PlatformKey;
          reason: 'missing_connection' | 'billing_not_verified';
        } => Boolean(issue),
      );
  }, [
    connectedBillingEnabled,
    getDefaultConnection,
    requireConnectedAccountsForPublishing,
    selectedPlatforms,
  ]);
  const handleTemplateAssetUpload = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>, target: 'hero' | 'logo') => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > MAX_TEMPLATE_FILE_BYTES) {
        toast.error('Please choose a file under 4MB for smooth previews.');
        event.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result === 'string') {
          if (target === 'hero') {
            setMediaTemplateHeroDataUrl(result);
          } else {
            setMediaTemplateLogoDataUrl(result);
          }
        }
      };
      reader.onerror = () => {
        logger.error('Template asset upload failed', reader.error);
        toast.error('Unable to read file. Please try again.');
      };
      reader.readAsDataURL(file);
    },
    [],
  );

  const uploadGeneratedMedia = useCallback(
    async (
      bucket: 'ad-images' | 'ad-videos',
      blob: Blob,
      extension: string,
      contentType: string,
    ) => {
      const userId = user?.id ?? 'anonymous';
      const safeExtension = extension.replace(/^\./, '');
      const filePath = `generated/${userId}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${safeExtension}`;
      const { error } = await supabase.storage.from(bucket).upload(filePath, blob, {
        cacheControl: '3600',
        upsert: false,
        contentType,
      });
      if (error) {
        throw new Error(error.message);
      }
      const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
      const publicUrl = data?.publicUrl;
      if (!publicUrl) {
        throw new Error('Unable to resolve public URL for generated media.');
      }
      return { url: publicUrl, path: filePath };
    },
    [user?.id],
  );
  const appendGeneratedMediaToGallery = useCallback(
    (media: Omit<AdMedia, 'display_order' | 'is_primary'>) => {
      setFormData((prev) => {
        const existing = Array.isArray(prev.media) ? prev.media : [];
        const filtered = media.templateAssetId
          ? existing.filter((item) => item.templateAssetId !== media.templateAssetId)
          : existing;
        const nextItem: AdMedia = {
          ...media,
          display_order: filtered.length,
          is_primary: filtered.length === 0,
        };
        const normalized = normalizeMediaOrdering([...filtered, nextItem]);
        return {
          ...prev,
          media: normalized,
        };
      });
    },
    [setFormData],
  );
  const [validationErrors, setValidationErrors] = useState<Record<string, string[]>>({});
  const previewMediaItem = selectPreviewMedia(formData.media);

  useEffect(() => {
    setTemplateCatalog(listTemplateCatalog());
  }, []);

  const fetchInitialData = useCallback(async () => {
    setInitialDataLoading(true);
    setInitialDataError(null);
    try {
      // Fetch categories
      const { data: categoriesData } = await supabase
        .from('ad_categories')
        .select('id, name')
        .match({ is_active: true, category_type: 'ad' })
        .order('name');

      setCategories((categoriesData as unknown as Category[]) || []);

    } catch (error) {
      logger.error('Error fetching data', error);
      setInitialDataError('Unable to load categories and platform limits. Please try again.');
      toast.error('Unable to load ad setup data. Please retry.');
    } finally {
      setInitialDataLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInitialData();
  }, [user, fetchInitialData]);

  useEffect(() => {
    setPlatformConfigs((prev) => {
      const updated = { ...prev };

      // Remove configs for deselected platforms
      Object.keys(updated).forEach((key) => {
        if (!selectedPlatforms.includes(key as PlatformKey)) {
          delete updated[key as PlatformKey];
        }
      });

      // Prefill budgets for selected platforms
      selectedPlatforms.forEach((platform) => {
        const existing = updated[platform] ?? ({} as PlatformConfig);
        const limit = platformBudgetLimits[platform];
        const normalizedPlacement = parsePlacementList(existing.placement).join(',');
        const defaultPlacement = DEFAULT_PLATFORM_PLACEMENTS[platform] ?? '';
        updated[platform] = {
          ...existing,
          budget: existing.budget || (limit ? String(limit) : ''),
          audience: existing.audience || '',
          placement:
            normalizedPlacement.length > 0
              ? normalizedPlacement
              : defaultPlacement,
          startDate: existing.startDate || '',
          endDate: existing.endDate || '',
          gender: existing.gender || 'all',
        };
      });

      return updated;
    });

    setPlacementPopoverOpen((prev) => {
      const next: Partial<Record<PlatformKey, boolean>> = {};
      selectedPlatforms.forEach((platform) => {
        if (prev?.[platform]) {
          next[platform] = prev[platform];
        }
      });
      return next;
    });
  }, [selectedPlatforms, platformBudgetLimits]);

  useEffect(() => {
    if (!user || !selectedPlatforms.includes('tiktok_ads')) {
      setTikTokCampaignNameStatus({ state: 'idle' });
      return;
    }

    const trimmedName = formData.title.trim();
    if (trimmedName.length < 2) {
      setTikTokCampaignNameStatus({ state: 'idle' });
      return;
    }

    const requestId = tiktokCampaignNameCheckRef.current + 1;
    tiktokCampaignNameCheckRef.current = requestId;

    const timerId = window.setTimeout(async () => {
      try {
        setTikTokCampaignNameStatus({ state: 'checking' });
        const { data, error } = await supabase.functions.invoke('tiktok-ads-integration', {
          body: {
            action: 'check_campaign_name',
            campaignName: trimmedName,
            credentialMode: publishingBillingMode,
          },
        });

        if (tiktokCampaignNameCheckRef.current !== requestId) return;

        if (error) {
          throw new Error(error.message ?? 'Unable to verify TikTok campaign name');
        }
        if (data?.error) {
          throw new Error(
            typeof data.error === 'string'
              ? data.error
              : 'Unable to verify TikTok campaign name',
          );
        }

        const exists = Boolean(data?.data?.exists);
        if (exists) {
          const existingName =
            (data?.data?.campaign?.name as string | undefined) ?? trimmedName;
          setTikTokCampaignNameStatus({ state: 'exists', campaignName: existingName });
        } else {
          setTikTokCampaignNameStatus({ state: 'available' });
        }
      } catch (checkError) {
        if (tiktokCampaignNameCheckRef.current !== requestId) return;
        const message =
          checkError instanceof Error
            ? checkError.message
            : 'Unable to verify TikTok campaign name';
        setTikTokCampaignNameStatus({ state: 'error', message });
      }
    }, 600);

    return () => {
      clearTimeout(timerId);
    };
  }, [formData.title, selectedPlatforms, user]);

  const effectiveEnabledPlatforms = useMemo<PlatformKey[]>(() => {
    if (isAdmin) {
      return enabledPlatforms;
    }
    if (enabledPlatforms.length > 0) {
      return enabledPlatforms;
    }
    return subscriptionStatus.allowedPlatforms as PlatformKey[];
  }, [enabledPlatforms, isAdmin, subscriptionStatus.allowedPlatforms]);

  useEffect(() => {
    if (platformAvailabilityLoading && !effectiveEnabledPlatforms.length) {
      return;
    }
    updateSelectedPlatforms((prev) =>
      prev.filter((platform) => effectiveEnabledPlatforms.includes(platform)),
    );
  }, [effectiveEnabledPlatforms, platformAvailabilityLoading, updateSelectedPlatforms]);

  useEffect(() => {
    if (isAdmin) {
      return;
    }
    updateSelectedPlatforms((prev) =>
      prev.filter((platform) => subscriptionStatus.allowedPlatforms.includes(platform)),
    );
  }, [subscriptionStatus.allowedPlatforms, isAdmin, updateSelectedPlatforms]);

  useEffect(() => {
    if (socialConnectionsLoading) {
      return;
    }
    if (!requireConnectedAccountsForPublishing) {
      return;
    }
    updateSelectedPlatforms((prev) => prev.filter((platform) => isPlatformConnected(platform)));
  }, [
    isPlatformConnected,
    requireConnectedAccountsForPublishing,
    socialConnectionsLoading,
    updateSelectedPlatforms,
  ]);

  const visiblePlatforms = useMemo<PlatformKey[]>(() => {
    const visibleSet = new Set<PlatformKey>(
      effectiveEnabledPlatforms.length ? effectiveEnabledPlatforms : [],
    );

    // Keep already-connected platforms visible in the selector so users can
    // recover from stale platform availability metadata without reconnecting.
    normalizeMetaSelection(connectedPlatforms).forEach((platform) => visibleSet.add(platform));

    return ALL_PLATFORMS.filter((platform) => visibleSet.has(platform));
  }, [connectedPlatforms, effectiveEnabledPlatforms]);

  const planAllowedPlatformIds = useMemo<PlatformKey[]>(() => {
    if (isAdmin) {
      return visiblePlatforms;
    }
    const allowedSet = new Set(subscriptionStatus.allowedPlatforms);
    return visiblePlatforms.filter((platform) => allowedSet.has(platform));
  }, [visiblePlatforms, subscriptionStatus.allowedPlatforms, isAdmin]);

  const connectedAllowedPlatformIds = useMemo<PlatformKey[]>(() => {
    if (!requireConnectedAccountsForPublishing) {
      return planAllowedPlatformIds;
    }
    const connectedSet = new Set(normalizeMetaSelection(connectedPlatforms));
    return planAllowedPlatformIds.filter((platform) => connectedSet.has(platform));
  }, [connectedPlatforms, planAllowedPlatformIds, requireConnectedAccountsForPublishing]);

  useEffect(() => {
    if (!(subscriptionStatus.isActive || isAdmin)) {
      return;
    }

    if (requireConnectedAccountsForPublishing && socialConnectionsLoading) {
      return;
    }

    if (selectedPlatforms.length > 0) {
      return;
    }

    const normalizedAllowed = normalizeMetaSelection(connectedAllowedPlatformIds);
    const collapsedAllowed = collapseMetaPlatforms(normalizedAllowed);

    const maxSelectable =
      subscriptionStatus.maxPlatforms === -1 || subscriptionStatus.maxPlatforms === undefined
        ? collapsedAllowed.length
        : subscriptionStatus.maxPlatforms ?? 0;

    if (collapsedAllowed.length === 0 || maxSelectable <= 0) {
      return;
    }

    const collapsedSelection = collapsedAllowed.slice(0, maxSelectable);
    const expandedSelection = normalizeMetaSelection(collapsedSelection);

    updateSelectedPlatforms(expandedSelection);
  }, [
    connectedAllowedPlatformIds,
    isAdmin,
    requireConnectedAccountsForPublishing,
    socialConnectionsLoading,
    selectedPlatforms.length,
    subscriptionStatus.isActive,
    subscriptionStatus.maxPlatforms,
    updateSelectedPlatforms,
  ]);

  const selectorVisiblePlatforms = useMemo(
    () => collapseMetaPlatforms(normalizeMetaSelection(visiblePlatforms)),
    [visiblePlatforms],
  );

  const selectorAllowedPlatforms = useMemo(
    () => collapseMetaPlatforms(normalizeMetaSelection(planAllowedPlatformIds)),
    [planAllowedPlatformIds],
  );
  const selectorConnectedPlatforms = useMemo(
    () => collapseMetaPlatforms(normalizeMetaSelection(connectedPlatforms)),
    [connectedPlatforms],
  );

  const displaySelectedPlatforms = useMemo(
    () => collapseMetaPlatforms(selectedPlatforms),
    [selectedPlatforms],
  );
  const selectedPlatformConnectionIds = useMemo<Partial<Record<PlatformKey, string>>>(() => {
    if (!requireConnectedAccountsForPublishing) {
      return {};
    }
    return selectedPlatforms.reduce((acc, platform) => {
      const connection = getDefaultConnection(platform);
      if (connection?.id) {
        acc[platform] = connection.id;
      }
      return acc;
    }, {} as Partial<Record<PlatformKey, string>>);
  }, [getDefaultConnection, requireConnectedAccountsForPublishing, selectedPlatforms]);
  const selectorPlatformDefaultConnections = useMemo<
    Partial<
      Record<
        PlatformKey,
        {
          accountName: string | null;
          billingStatus: 'verified' | 'unverified' | 'unknown' | 'error';
          hasDefault: boolean;
        }
      >
    >
  >(
    () =>
      selectorVisiblePlatforms.reduce((acc, platform) => {
        const connection = getDefaultConnection(platform);
        if (!connection) {
          acc[platform] = {
            accountName: null,
            billingStatus: 'unknown',
            hasDefault: false,
          };
          return acc;
        }

        const accountName = connection.accountFullName ??
          connection.accountName ??
          connection.accountId ??
          null;

        acc[platform] = {
          accountName,
          billingStatus: connection.billingStatus,
          hasDefault: connection.isDefault && connection.status === 'connected',
        };
        return acc;
      }, {} as Partial<
        Record<
          PlatformKey,
          {
            accountName: string | null;
            billingStatus: 'verified' | 'unverified' | 'unknown' | 'error';
            hasDefault: boolean;
          }
        >
      >),
    [selectorVisiblePlatforms, getDefaultConnection],
  );

  const selectorSelectedPlatforms = displaySelectedPlatforms;
  const hasVisiblePublishingPlatforms = selectorVisiblePlatforms.length > 0;

  const fieldErrorMap: Record<string, string> = {
    title: 'title',
    description: 'description',
    cta_url: 'ctaUrl',
    media: 'imageUrl',
  };

  const selectedTemplate = useMemo(
    () =>
      selectedTemplateId
        ? templateCatalog.find((template) => template.id === selectedTemplateId) || null
        : null,
    [selectedTemplateId, templateCatalog],
  );

  const templateMediaSourceLabels: Record<Exclude<TemplateMediaResolutionSource, null>, string> = {
    storage: 'Signed preview',
    templateVideoUrl: 'Template video URL',
    preview: 'Catalog preview',
    thumbnail: 'Poster image',
  };

  const activeTemplateState = selectedTemplateId
    ? templateMediaState[selectedTemplateId]
    : undefined;

  const isTemplateMediaLoading =
    selectedTemplateId !== null && templateMediaLoadingId === selectedTemplateId;

  const activeSourceLabel =
    activeTemplateState?.source && activeTemplateState.source !== null
      ? templateMediaSourceLabels[activeTemplateState.source]
      : undefined;

  const platformNames: Record<PlatformKey, string> = {
    google_ads: 'Google Ads',
    facebook_ads: 'Facebook Ads',
    instagram_ads: 'Instagram Ads',
    tiktok_ads: 'TikTok Ads',
    youtube_ads: 'YouTube Ads',
  };

  const parsePlacementList = (value: string | undefined): string[] => {
    if (!value) return [];
    return Array.from(
      new Set(
        value
          .split(',')
          .map((item) => item.trim().toLowerCase())
          .filter((item) => item.length > 0)
          .flatMap((item) => LEGACY_PLACEMENT_ALIASES[item] ?? [item]),
      ),
    );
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

  const isRequiredFieldSatisfied = (field: string): boolean => {
    switch (field) {
      case 'title':
        return Boolean(formData.title?.trim());
      case 'description':
        return Boolean(formData.description?.trim());
      case 'ctaUrl':
        return Boolean(formData.cta_url?.trim());
      case 'ctaText':
        return Boolean(formData.cta_text?.trim());
      case 'imageUrl':
        return formData.media.some((item) => item.type === 'image');
      case 'videoUrl':
        return formData.media.some((item) => item.type === 'video');
      default:
        return false;
    }
  };

  const isTargetingRequirementMet = (
    platform: PlatformKey,
    field: PlatformTargetingField,
  ): boolean => {
    if (!field.required) return true;
    const config = platformConfigs[platform];
    const value = config?.[field.key];
    if (typeof value === 'string') {
      if (!value.trim()) return false;
      if (field.type === 'number') {
        const numeric = Number(value);
        if (Number.isNaN(numeric)) return false;
        if (field.min !== undefined && numeric < field.min) return false;
        if (field.max !== undefined && numeric > field.max) return false;
      }
      return true;
    }
    if (value === undefined || value === null) {
      return false;
    }
    if (field.type === 'number') {
      const numeric = Number(value);
      if (Number.isNaN(numeric)) return false;
      if (field.min !== undefined && numeric < field.min) return false;
      if (field.max !== undefined && numeric > field.max) return false;
    }
    return true;
  };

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

  function handleInputChange<K extends keyof AdFormData>(field: K, value: AdFormData[K]): void;
  function handleInputChange<K extends keyof AdFormData, S extends keyof AdFormData[K] & string>(
    field: `${K}.${S}`,
    value: AdFormData[K][S],
  ): void;
  function handleInputChange(field: string, value: unknown) {
    const normalizedValue = applyAdCopyLimits(field, value);
    if (field.includes('.')) {
      const [parent, child] = field.split('.') as [keyof AdFormData, string];
      setFormData((prev) => ({
        ...prev,
        [parent]: {
          ...(prev[parent] as Record<string, unknown>),
          [child]: normalizedValue,
        },
      }));
    } else {
      const key = field as keyof AdFormData;
      if (key === 'media' && Array.isArray(value)) {
        setFormData((prev) => ({
          ...prev,
          media: normalizeMediaOrdering(value as AdMedia[]),
        }));
      } else {
        setFormData((prev) => ({
          ...prev,
          [key]: normalizedValue as AdFormData[typeof key],
        }));
      }
    }

    const errorField = fieldErrorMap[field];
    if (errorField) {
      setValidationErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[errorField];
        return newErrors;
      });
    }
  }

  const handlePlatformConfigChange = (
    platform: PlatformKey,
    field: keyof PlatformConfig,
    value: string,
  ) => {
    let locationConflict: { incoming: string; existing: string } | null = null;
    setPlatformConfigs((prev) => {
      const targets =
        platform === META_PRIMARY_PLATFORM || META_LINKED_PLATFORMS.includes(platform)
          ? [META_PRIMARY_PLATFORM, ...META_LINKED_PLATFORMS]
          : [platform];

      const next = { ...prev };
      targets.forEach((key) => {
        const existing = prev[key] ?? ({} as PlatformConfig);
        let nextValue = value;
        if (field === 'locations') {
          const { nextValue: enforcedValue, conflict } = enforceLocationTokenValue(
            value,
            existing.locations,
          );
          nextValue = enforcedValue;
          if (conflict && !locationConflict) {
            locationConflict = conflict;
          }
        }
        next[key] = {
          ...existing,
          [field]: nextValue,
        };
      });
      return next;
    });
    const resolvedLocationConflict = locationConflict as
      | { incoming: string; existing: string }
      | null;
    if (resolvedLocationConflict) {
      toast.error(
        `“${resolvedLocationConflict.incoming}” overlaps with “${resolvedLocationConflict.existing}”. Remove one of the locations before continuing.`,
      );
    }
  };

  const handleScheduleRangeChange = (
    platform: PlatformKey,
    field: 'startDate' | 'endDate',
    value: string,
  ) => {
    const nextValue = value.trim();
    if (!nextValue) {
      handlePlatformConfigChange(platform, field, '');
      return;
    }

    const config = platformConfigs[platform] ?? ({} as PlatformConfig);
    const currentStart = config.startDate ?? '';
    const currentEnd = config.endDate ?? '';
    const minStartDateTime = currentDateTimeMin;
    const minStartTimestamp = new Date(minStartDateTime).getTime();

    if (field === 'startDate') {
      const normalizedStart =
        nextValue < minStartDateTime ? minStartDateTime : nextValue;
      handlePlatformConfigChange(platform, 'startDate', normalizedStart);

      if (
        currentEnd &&
        new Date(currentEnd).getTime() <= new Date(normalizedStart).getTime()
      ) {
        handlePlatformConfigChange(platform, 'endDate', '');
      }
      return;
    }

    const minAllowed =
      currentStart && new Date(currentStart).getTime() > minStartTimestamp
        ? currentStart
        : minStartDateTime;
    const normalizedEnd = nextValue < minAllowed ? minAllowed : nextValue;
    handlePlatformConfigChange(platform, 'endDate', normalizedEnd);
  };

  const getScheduleSliderValue = (config: PlatformConfig): [number, number] => {
    const startDate = parseLocalDateTime(config.startDate);
    const endDate = parseLocalDateTime(config.endDate);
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

    const existingConfig = platformConfigs[platform] ?? ({} as PlatformConfig);
    const existingStart = parseLocalDateTime(existingConfig.startDate);
    const existingEnd = parseLocalDateTime(existingConfig.endDate);

    let nextStartDate = new Date(
      scheduleRangeAnchorDate.getTime() + startOffset * DAY_IN_MS,
    );
    const nextEndDate = new Date(
      scheduleRangeAnchorDate.getTime() + endOffset * DAY_IN_MS,
    );

    nextStartDate.setHours(existingStart?.getHours() ?? 9, existingStart?.getMinutes() ?? 0, 0, 0);
    nextEndDate.setHours(existingEnd?.getHours() ?? 18, existingEnd?.getMinutes() ?? 0, 0, 0);

    const minStartDate = parseLocalDateTime(currentDateTimeMin);
    if (minStartDate && nextStartDate.getTime() < minStartDate.getTime()) {
      nextStartDate = minStartDate;
    }

    if (nextEndDate.getTime() <= nextStartDate.getTime()) {
      nextEndDate.setDate(nextStartDate.getDate() + 1);
    }

    handlePlatformConfigChange(platform, 'startDate', toDateTimeLocalValue(nextStartDate));
    handlePlatformConfigChange(platform, 'endDate', toDateTimeLocalValue(nextEndDate));
  };

  const updatePlacementSelection = (platform: PlatformKey, value: string) => {
    setPlatformConfigs((prev) => {
      const targets =
        platform === META_PRIMARY_PLATFORM || META_LINKED_PLATFORMS.includes(platform)
          ? [META_PRIMARY_PLATFORM, ...META_LINKED_PLATFORMS]
          : [platform];

      const next = { ...prev };

      targets.forEach((key) => {
        const existing = prev[key] ?? ({} as PlatformConfig);

        if (value === '__clear__') {
          next[key] = {
            ...existing,
            placement: '',
          };
          return;
        }

        const selections = new Set(parsePlacementList(existing.placement));

        if (selections.has(value)) {
          selections.delete(value);
        } else {
          selections.add(value);
        }

        next[key] = {
          ...existing,
          placement: Array.from(selections).join(','),
        };
      });

      return next;
    });
  };

  const handleBusinessHours = <K extends BusinessHourField>(
    day: Day,
    field: K,
    value: BusinessHour[K],
  ) => {
    setFormData((prev) => ({
      ...prev,
      business_hours: {
        ...prev.business_hours,
        [day]: {
          ...prev.business_hours[day],
          [field]: value,
        },
      },
    }));
  };

  const generateSlug = (title: string) => {
    return (
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') +
      '-' +
      Math.random().toString(36).substr(2, 6)
    );
  };

  const handleTemplateSelect = async (templateId: string) => {
    const template = getTemplateById(templateId);
    if (!template) {
      toast.error('The selected template could not be found. Please try again.');
      logger.error('Template selection failed', { templateId });
      return;
    }

    const applied = applyTemplate(template.template, template.defaultValues);
    const requestId = templateMediaRequestRef.current + 1;
    templateMediaRequestRef.current = requestId;

    setFormData((prev) => {
      if (!Array.isArray(prev.media)) {
        return prev;
      }
      if (!prev.media.some((item) => item.templateId || item.templateAssetId)) {
        return prev;
      }
      const preserved = stripTemplateDerivedMedia(prev.media ?? []);
      return {
        ...prev,
        media: normalizeMediaOrdering(preserved),
      };
    });

    setFormData((prev) => ({
      ...prev,
      title: applied.title || prev.title,
      description: applied.description || prev.description,
      cta_text: applied.cta || prev.cta_text,
      cta_url: template.defaultValues.cta_url || prev.cta_url,
      services: template.suggestedServices?.length
        ? template.suggestedServices.join(', ')
        : prev.services,
    }));

    setSelectedTemplateId(templateId);
    setTemplateMediaQueue([]);
    setTemplateMediaLoadingId(templateId);
    setTemplateMediaState((prev) => ({
      ...prev,
      [templateId]: { source: null },
    }));

    let fetchResult: Awaited<ReturnType<typeof getTemplateMediaAssets>> | null = null;
    let encounteredFatalError = false;

    try {
      fetchResult = await getTemplateMediaAssets(templateId);
    } catch (error) {
      encounteredFatalError = true;
      const message =
        error instanceof Error ? error.message : 'Failed to load template media assets.';
      if (templateMediaRequestRef.current === requestId) {
        setTemplateMediaState((prev) => ({
          ...prev,
          [templateId]: { source: null, errorMessage: message },
        }));
        toast.error(
          'Template applied, but we could not load the media preview. Please try again later.',
        );
      }
      logger.error('Template media fetch threw an unexpected error', { templateId, error });
    } finally {
      if (templateMediaRequestRef.current === requestId) {
        setTemplateMediaLoadingId(null);
      }
    }

    if (templateMediaRequestRef.current !== requestId) {
      return;
    }

    if (fetchResult) {
      setTemplateMediaQueue(fetchResult.assets);
      setTemplateMediaState((prev) => ({
        ...prev,
        [templateId]: {
          source: fetchResult?.source ?? null,
          errorMessage: fetchResult?.errorMessage,
        },
      }));

      if (fetchResult.assets.length > 0) {
        setFormData((prev) => {
          const existingMedia = Array.isArray(prev.media) ? prev.media : [];
          const preserved = stripTemplateDerivedMedia(existingMedia);
          const normalizedPreserved = normalizeMediaOrdering(preserved);
          const hasExistingPrimary = normalizedPreserved.some((item) => item.is_primary);
          const templateMedia = mapTemplateAssetsToGalleryMedia(
            templateId,
            fetchResult.assets,
            hasExistingPrimary,
          );
          const merged = normalizeMediaOrdering([...templateMedia, ...normalizedPreserved]);
          return {
            ...prev,
            media: merged,
          };
        });
      }

      if (fetchResult.errorMessage) {
        toast.warning('Video preview unavailable. Showing a fallback asset instead.', {
          description: fetchResult.errorMessage,
        });
        logger.error('Template media fallback used after signed URL failure', {
          templateId,
          error: fetchResult.errorMessage,
        });
      }
    }

    setTemplateModalOpen(false);

    if (!encounteredFatalError) {
      toast.success(`Applied the "${template.name}" template`);
      logger.info('Template applied to create-ad form', {
        templateId,
        mediaSource: fetchResult?.source ?? null,
        usedFallback: Boolean(fetchResult?.errorMessage),
      });
    } else {
      logger.warn('Template applied without preview assets due to fetch error', { templateId });
    }
  };

  const handleTemplateClear = () => {
    setFormData((prev) => ({
      ...prev,
      media: normalizeMediaOrdering(
        stripTemplateDerivedMedia(Array.isArray(prev.media) ? prev.media : []),
      ),
    }));
    setSelectedTemplateId(null);
    setTemplateMediaQueue([]);
    setTemplateMediaLoadingId(null);
    setTemplateMediaState({});
    logger.info('Cleared selected template for create-ad form');
  };

  const handleGenerateImageTemplate = useCallback(
    async (template: MediaTemplateDefinition) => {
      const node = imageTemplateRefs.current[template.id];
      if (!node) {
        toast.error(
          'Unable to capture the template preview. Please reopen the modal and try again.',
        );
        return;
      }
      setMediaTemplateLoading((prev) => ({ ...prev, [template.id]: true }));
      try {
        const dataUrl = await toPng(node, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: '#0f172a',
          skipFonts: true,
        });
        const blob = dataUrlToBlob(dataUrl);
        const { url, path } = await uploadGeneratedMedia(
          'ad-images',
          blob,
          'png',
          blob.type || 'image/png',
        );
        appendGeneratedMediaToGallery({
          url,
          image_url: url,
          type: 'image',
          bucket: 'ad-images',
          templateId: template.id,
          templateAssetId: path,
          source: 'media-template',
        });
        toast.success('Template image added to your gallery.');
      } catch (error) {
        logger.error('Image template generation failed', { templateId: template.id, error });
        toast.error('Unable to generate image. Please try again.');
      } finally {
        setMediaTemplateLoading((prev) => ({ ...prev, [template.id]: false }));
      }
    },
    [appendGeneratedMediaToGallery, uploadGeneratedMedia],
  );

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

  const handleSave = async (
    status: 'draft' | 'pending_approval' | 'approved',
    shouldPublish = false,
  ) => {
    const primaryImageUrl = getPrimaryMediaUrl(formData.media);
    const primaryVideoUrl = getPrimaryVideoUrl(formData.media);

    const { valid, errors } = validateAdDataForPlatforms(
      {
        title: formData.title,
        description: formData.description,
        ctaUrl: formData.cta_url,
        ctaText: formData.cta_text,
        imageUrl: primaryImageUrl ?? undefined,
        videoUrl: primaryVideoUrl ?? undefined,
      },
      selectedPlatforms,
    );
    setValidationErrors(errors);
    if (!valid) {
      toast.error('Please fix the highlighted errors');
      return;
    }

    if (shouldPublish && displaySelectedPlatforms.length === 0) {
      toast.error('Please select at least one platform before publishing');
      return;
    }

    if (requireConnectedAccountsForPublishing) {
      const disconnectedSelections = selectedPlatforms.filter(
        (platform) => !isPlatformConnected(platform),
      );
      if (disconnectedSelections.length > 0) {
        const platformLabel =
          platformNames[disconnectedSelections[0]] || disconnectedSelections[0];
        toast.error(`${platformLabel} is not connected. Connect it in Settings before publishing.`);
        return;
      }
    }

    if (!canEditAds()) {
      toast.error(getReadOnlyReason() || 'You cannot edit ads at this time');
      return;
    }

    if (status === 'pending_approval' && !isAdmin && !subscriptionStatus.isActive) {
      toast.error('Activate your subscription to submit ads for approval.');
      return;
    }

    if (!canCreateAd()) {
      toast.error('Ad limit reached');
      return;
    }

    setLoading(true);
    try {
      const globalBudgetString =
        typeof formData.budget === 'number' && formData.budget > 0
          ? String(formData.budget)
          : '';
      const filteredPlatformConfigs = Object.fromEntries(
        Object.entries(platformConfigs)
          .filter(([key]) => selectedPlatforms.includes(key as PlatformKey))
          .map(([platform, config]) => {
            const typedPlatform = platform as PlatformKey;
            const resolvedBudget = platformDailyBudgets[typedPlatform];
            return [
              platform,
              {
                ...config,
                budget:
                  resolvedBudget && resolvedBudget > 0
                    ? String(resolvedBudget)
                    : config?.budget || globalBudgetString,
              },
            ];
          }),
      );
      const scheduleWindows = scheduleSummary.windows;

      if (shouldPublish) {
        const missingStart = scheduleWindows.filter((window) => !window.start);
        const missingEnd = scheduleWindows.filter((window) => !window.end);
        if (missingStart.length || missingEnd.length) {
          toast.error('Please provide start and end date/time for every selected platform.');
          return;
        }
        const nonFutureStarts = scheduleWindows.filter(
          (window) => window.start && window.start.getTime() <= Date.now(),
        );
        if (nonFutureStarts.length) {
          const first = nonFutureStarts[0];
          const platformKey = first.platform as PlatformKey;
          const platformLabel = platformNames[platformKey] || String(first.platform);
          toast.error(`${platformLabel} start date/time must be in the future.`);
          return;
        }
        const invalidRanges = scheduleWindows.filter(
          (window) => window.start && window.end && window.end <= window.start,
        );
        if (invalidRanges.length) {
          toast.error('Each platform schedule must end after it begins.');
          return;
        }
        const missingBudgetPlatforms = selectedPlatforms.filter((platform) => {
          const budget = platformDailyBudgets[platform];
          return !(typeof budget === 'number' && budget > 0);
        });
        if (missingBudgetPlatforms.length > 0) {
          const platformLabel =
            platformNames[missingBudgetPlatforms[0]] || missingBudgetPlatforms[0];
          toast.error(`Set a daily budget for ${platformLabel} before publishing.`);
          return;
        }
        const platformsMissingTargeting = displaySelectedPlatforms
          .map((platform) => {
            const targetingFields = PLATFORM_TARGETING_FIELDS[platform] ?? [];
            const missingFields = targetingFields.filter(
              (field) => field.required && !isTargetingRequirementMet(platform, field),
            );
            if (missingFields.length === 0) return null;
            return {
              platform,
              fields: missingFields.map((field) => field.label),
            };
          })
          .filter(
            (
              entry,
            ): entry is {
              platform: PlatformKey;
              fields: string[];
            } => Boolean(entry),
          );
        if (platformsMissingTargeting.length > 0) {
          const first = platformsMissingTargeting[0];
          const platformLabel = platformNames[first.platform] || first.platform;
          toast.error(
            `Add ${first.fields.join(', ')} for ${platformLabel} before publishing.`,
          );
          return;
        }
        const publishDuration = scheduleSummary.durationDays;
        if (!publishDuration || publishDuration <= 0) {
          toast.error('Set valid start and end dates for at least one platform.');
          return;
        }
        const normalizedDailyBudget = totalDailyBudget;
        if (normalizedDailyBudget <= 0) {
          toast.error('Enter a daily budget greater than zero to publish.');
          return;
        }
        if (
          requireConnectedAccountsForPublishing &&
          connectedBillingEnabled &&
          selectedPlatformBillingIssues.length > 0
        ) {
          const first = selectedPlatformBillingIssues[0];
          const platformLabel = platformNames[first.platform] || first.platform;
          const reasonMessage =
            first.reason === 'missing_connection'
              ? `${platformLabel} has no connected default account.`
              : `${platformLabel} billing is not verified yet.`;
          toast.error(`${reasonMessage} Verify accounts in Social Connections before publishing.`);
          return;
        }
      }

      const durationDaysForRecord = scheduleSummary.durationDays ?? null;
      const targetStatus =
        !isAdmin && canSelfPublish && status === 'pending_approval' ? 'approved' : status;
      const allowDirectPublish = isAdmin || canSelfPublish;

      const adData: Record<string, unknown> = {
        user_id: user?.id,
        title: formData.title,
        description: formData.description,
        category_id: formData.category_id || null,
        objective: formData.objective,
        cta_text: formData.cta_text,
        cta_url: formData.cta_url,
        image_url: primaryImageUrl ?? null,
        video_url: primaryVideoUrl ?? null,
        services: formData.services
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        budget:
          totalDailyBudget > 0
            ? totalDailyBudget
            : Number.isFinite(dailyBudgetValue)
              ? dailyBudgetValue
              : null,
        audience_demographics: formData.audience_demographics || null,
        status: targetStatus as 'draft' | 'pending_approval' | 'approved',
        unique_slug: generateSlug(formData.title),
        duration_days: durationDaysForRecord,
        publishing_platforms: selectedPlatforms as PlatformKey[],
        template_id: selectedTemplateId,
        template_media_preview: templateMediaQueue.map((asset) => ({
          id: asset.id,
          type: asset.type,
          url: asset.url,
          source: asset.source,
          title: asset.title,
        })),
        // Admin users get all features, otherwise check subscription
        ...((isAdmin || subscriptionStatus.hasAdvancedFeatures) && {
          business_hours: normalizeBusinessHours(formData.business_hours),
          social_links: formData.social_links,
        }),
      };

      const { data: adResponse, error } = await (supabase.from('ads') as any)
        .insert([adData])
        .select()
        .single();

      if (error) throw error;

      // Save any uploaded media to the ad_images table
      if (formData.media.length > 0 && adResponse) {
        const mediaPayload = formData.media.map((item) => ({
          ad_id: adResponse.id,
          image_url: item.url,
          display_order: item.display_order,
          is_primary: item.is_primary,
          media_type: item.type,
          bucket: item.bucket,
          mime_type: item.mime_type ?? null,
          file_size: item.size_bytes ?? null,
          metadata: buildMediaMetadata(item),
        }));
        const { error: mediaError } = await (supabase.from('ad_images') as any).insert(mediaPayload);

        if (mediaError) {
          logger.error('Error saving ad media', mediaError);
          const { error: cleanupError } = await (supabase.from('ads') as any)
            .delete()
            .eq('id', adResponse.id);
          if (cleanupError) {
            logger.error('Failed to rollback ad after media insertion error', cleanupError);
          }
          throw new Error('Unable to save ad media. Your ad was not created.');
        }
      }

      // If publishing, call the publish function for admins only
      if (shouldPublish && adResponse && allowDirectPublish) {
        openPublishProgress(adResponse.id, formData.title, selectedPlatforms);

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
            adId: adResponse.id,
            platforms: selectedPlatforms,
            platformConfigs: filteredPlatformConfigs,
            platformConnectionIds: selectedPlatformConnectionIds,
            persistBlockingIssues: true,
            requestContext: 'ads_create',
          },
        });

        if (preflightError) {
          logger.warn('Preflight check failed to run', preflightError);
          toast.warning('Ad created, but pre-publish checks failed to run. Review status in Manage Ads.');
          navigateToPublishDetails(adResponse.id);
          return;
        }

        if (!preflightData?.success) {
          const firstIssue = preflightData?.blockingIssues?.[0];
          const issuePlatform = firstIssue?.platform
            ? platformNames[firstIssue.platform] || firstIssue.platform
            : null;
          const issueField = firstIssue?.field ? ` (${firstIssue.field})` : '';
          const issueMessage = firstIssue?.message ??
            'Publishing requirements were not met for one or more platforms.';
          toast.error(
            issuePlatform ? `${issuePlatform}${issueField}: ${issueMessage}` : issueMessage,
          );
          navigateToPublishDetails(adResponse.id);
          return;
        }

        const { error: publishError } = await supabase.functions.invoke('publish-to-platforms', {
          body: {
            adId: adResponse.id,
            platforms: selectedPlatforms,
            platformConfigs: filteredPlatformConfigs,
            platformConnectionIds: selectedPlatformConnectionIds,
          },
        });

        if (publishError) {
          logger.warn('Publishing failed', publishError);
          toast.warning('Ad created, but publishing failed. Review status in Manage Ads.');
          navigateToPublishDetails(adResponse.id);
          return;
        }
        toast.success('Ad created and publishing started.');
        void publishProgress.refresh();
        return;
      } else {
        const successMessage =
          isAdmin || targetStatus === 'approved'
            ? 'Ad created and approved successfully!'
            : targetStatus === 'draft'
              ? 'Ad saved as draft'
              : 'Ad submitted for approval';

        toast.success(successMessage);
      }

      navigate('/dashboard');
    } catch (error: unknown) {
      logger.error('Error saving ad', error);
      const message = error instanceof Error ? error.message : 'Failed to save ad';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleAIGenerate = (result: AIGenerationResult) => {
    logger.debug('AI modal result received');

    const pickFirstString = (...values: Array<unknown>): string | undefined => {
      for (const value of values) {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (trimmed.length > 0) {
            return trimmed;
          }
        }
      }
      return undefined;
    };

    const servicesText =
      result?.services_text ??
      (Array.isArray(result?.services) ? result.services.join(', ') : undefined) ??
      (Array.isArray(result?.content?.services) ? result.content.services.join(', ') : undefined) ??
      '';

    const normalizedImages = Array.isArray(result?.images)
      ? (result.images as Array<{ url?: string; ratio?: string; source?: string } | string>)
          .map((item): { url: string; ratio?: string; source: string } | null => {
            if (typeof item === 'string') {
              const trimmed = item.trim();
              return trimmed.length > 0 ? { url: trimmed, source: 'ai' } : null;
            }
            if (item?.url && item.url.trim().length > 0) {
              return {
                url: item.url.trim(),
                ratio: item.ratio,
                source: item.source ?? 'ai',
              };
            }
            return null;
          })
          .filter((img): img is { url: string; ratio?: string; source: string } =>
            Boolean(img?.url),
          )
      : [];

    const fallbackImageCandidates = [result?.image_url, result?.content?.image_url].filter(
      (url): url is string => typeof url === 'string' && url.trim().length > 0,
    );

    for (const candidate of fallbackImageCandidates) {
      const normalized = candidate.trim();
      if (!normalizedImages.some((img) => img.url === normalized)) {
        normalizedImages.push({ url: normalized, source: 'ai' });
      }
    }

    const dedupedGeneratedImages = normalizedImages.filter(
      (img, index, arr) => arr.findIndex((item) => item.url === img.url) === index,
    );

    const normalizedVideos = Array.isArray(result?.videos)
      ? result.videos
          .map(
            (
              item,
            ):
              | {
                  url: string;
                  source: string;
                  provider?: string;
                  thumbnailUrl?: string;
                  durationSeconds?: number;
                }
              | null => {
            if (!item) return null;
            if (typeof item === 'string') {
              const trimmed = item.trim();
              return trimmed.length > 0 ? { url: trimmed, source: 'ai' as const } : null;
            }
            const url = typeof item.url === 'string' ? item.url.trim() : '';
            if (!url || (item.status && item.status !== 'ready')) {
              return null;
            }
            return {
              url,
              source: item.source ?? item.provider ?? 'ai',
              provider: item.provider,
              thumbnailUrl: item.thumbnailUrl,
              durationSeconds: item.durationSeconds,
            };
            },
          )
          .filter(
            (
              video,
            ): video is {
              url: string;
              source: string;
              provider?: string;
              thumbnailUrl?: string;
              durationSeconds?: number;
            } => Boolean(video?.url),
          )
      : [];

    const fallbackVideoCandidates = [result?.video_url, result?.content?.video_url].filter(
      (url): url is string => typeof url === 'string' && url.trim().length > 0,
    );

    for (const candidate of fallbackVideoCandidates) {
      const normalized = candidate.trim();
      if (!normalizedVideos.some((video) => video.url === normalized)) {
        normalizedVideos.push({ url: normalized, source: 'ai' });
      }
    }

    const dedupedGeneratedVideos = normalizedVideos.filter(
      (video, index, arr) => arr.findIndex((item) => item.url === video.url) === index,
    );

    const budgetCandidate =
      result?.budget ??
      result?.campaign_budget ??
      (result?.content as Record<string, unknown>)?.budget;
    const parsedBudget =
      typeof budgetCandidate === 'number'
        ? budgetCandidate
        : typeof budgetCandidate === 'string'
          ? Number(budgetCandidate.replace(/[^\d.]/g, ''))
          : undefined;

    const contentRecord =
      result?.content && typeof result.content === 'object'
        ? (result.content as Record<string, unknown>)
        : null;
    const demographicsSource =
      result?.audience_demographics ??
      result?.targeting_details ??
      result?.targeting ??
      result?.target_audience ??
      result?.targetAudience ??
      (contentRecord?.['target_audience'] as unknown) ??
      (contentRecord?.['targetAudience'] as unknown) ??
      '';
    const demographics = Array.isArray(demographicsSource)
      ? demographicsSource.join(', ')
      : typeof demographicsSource === 'object' && demographicsSource !== null
        ? Object.values(demographicsSource as Record<string, unknown>)
            .filter((value) => typeof value === 'string')
            .join(', ')
        : typeof demographicsSource === 'string'
          ? demographicsSource
          : '';

    const resolvedCtaUrlValue = pickFirstString(
      result?.cta_url,
      result?.content?.cta_url,
      result?.content?.ctaUrl,
      result?.social_links?.website,
    );

    setFormData((prev) => {
      const resolvedTitle =
        result?.title ?? result?.generatedText?.title ?? result?.content?.headline ?? prev.title;
      const resolvedDescription =
        result?.description ??
        result?.generatedText?.description ??
        result?.content?.body ??
        prev.description;
      const resolvedCta =
        result?.cta_text ??
        result?.generatedText?.cta_text ??
        result?.content?.cta ??
        prev.cta_text;

      const trimmedTitleSource =
        typeof resolvedTitle === 'string' && resolvedTitle.trim().length > 0
          ? resolvedTitle.trim()
          : prev.title;
      const trimmedDescriptionSource =
        typeof resolvedDescription === 'string' && resolvedDescription.trim().length > 0
          ? resolvedDescription.trim()
          : prev.description;
      const truncatedTitle = truncateAtWordBoundary(trimmedTitleSource, AD_TITLE_MAX_LENGTH);
      const truncatedDescription = truncateAtWordBoundary(
        trimmedDescriptionSource,
        AD_DESCRIPTION_MAX_LENGTH,
      );
      const nextCta =
        typeof resolvedCta === 'string' && resolvedCta.trim().length > 0
          ? resolvedCta
          : prev.cta_text;
      const nextCtaUrl = resolvedCtaUrlValue ?? prev.cta_url;
      const nextServices = servicesText || prev.services;
      const nextAudience =
        demographics && demographics.trim().length > 0 ? demographics : prev.audience_demographics;
      const nextBudget =
        parsedBudget !== undefined && !Number.isNaN(parsedBudget) ? parsedBudget : prev.budget;

      const nextSocialLinks = { ...prev.social_links };
      if (nextCtaUrl && (!nextSocialLinks.website || nextSocialLinks.website.trim().length === 0)) {
        nextSocialLinks.website = nextCtaUrl;
      }

      const base: AdFormData = {
        ...prev,
        title: truncatedTitle,
        description: truncatedDescription,
        cta_text: nextCta,
        cta_url: nextCtaUrl,
        services: nextServices,
        audience_demographics: nextAudience,
        budget: nextBudget,
        social_links: nextSocialLinks,
      };

      if (dedupedGeneratedImages.length === 0 && dedupedGeneratedVideos.length === 0) {
        return base;
      }

      // Remove any media originating from templates before merging AI results. This
      // ensures template videos and images are not retained once the user
      // triggers AI generation.
      const existingMedia = Array.isArray(prev.media) ? stripTemplateDerivedMedia(prev.media) : [];
      const generatedVideoMedia: AdMedia[] = dedupedGeneratedVideos.map((video, index) => ({
        url: video.url,
        image_url: video.thumbnailUrl ?? video.url,
        source: video.source ?? 'ai',
        display_order: index,
        is_primary: index === 0,
        type: 'video',
        bucket: 'ad-videos',
        provider: video.provider,
        thumbnailUrl: video.thumbnailUrl,
        durationSeconds: video.durationSeconds,
      }));

      const generatedImageMedia: AdMedia[] = dedupedGeneratedImages.map((img, index) => ({
        url: img.url,
        image_url: img.url,
        source: img.source ?? 'ai',
        display_order: generatedVideoMedia.length + index,
        is_primary: generatedVideoMedia.length === 0 && index === 0,
        type: 'image',
        bucket: 'ad-images',
      }));

      const generatedGallery: AdMedia[] = [...generatedVideoMedia, ...generatedImageMedia];
      if (generatedGallery.length === 0) {
        return base;
      }

      const filteredExisting = existingMedia
        .filter(
          (mediaItem) =>
            !generatedGallery.some(
              (generated) => generated.url === (mediaItem.url ?? mediaItem.image_url ?? ''),
            ),
        )
        .filter((mediaItem) => {
          if (dedupedGeneratedVideos.length === 0) return true;
          return mediaItem.type !== 'video';
        })
        .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
        .map((mediaItem, index) => ({
          ...mediaItem,
          display_order: generatedGallery.length + index,
          is_primary: false,
        }));

      return {
        ...base,
        media: normalizeMediaOrdering([...generatedGallery, ...filteredExisting]),
      };
    });

    const platformSuggestions = (() => {
      const suggestions = result?.platform_suggestions;
      if (suggestions && typeof suggestions === 'object' && !Array.isArray(suggestions)) {
        return suggestions as Record<string, unknown>;
      }

      const legacyPlatforms = (result as Record<string, unknown>)?.platforms;
      if (
        legacyPlatforms &&
        typeof legacyPlatforms === 'object' &&
        !Array.isArray(legacyPlatforms)
      ) {
        return legacyPlatforms as Record<string, unknown>;
      }

      return {};
    })();

    const allowedPlatformSet = new Set<PlatformKey>(
      normalizeMetaSelection(connectedAllowedPlatformIds),
    );
    const visiblePlatformSet = new Set<PlatformKey>(normalizeMetaSelection(visiblePlatforms));
    const candidateSuggestions: { platform: PlatformKey; confidence: number }[] = [];

    const normalizeConfidence = (value: unknown): number => {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'boolean') return value ? 1 : 0;
      if (typeof value === 'string') {
        const lowered = value.toLowerCase();
        if (lowered.includes('high')) return 0.9;
        if (lowered.includes('medium')) return 0.6;
        if (lowered.includes('low')) return 0.3;
        if (lowered.includes('yes') || lowered.includes('recommend')) return 0.8;
        return 0.5;
      }
      if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (typeof obj.confidence === 'number') return obj.confidence;
        if (typeof obj.score === 'number') return obj.score;
        if (typeof obj.priority === 'number') return obj.priority;
        if (typeof obj.value === 'number') return obj.value;
        if (typeof obj.level === 'string') return normalizeConfidence(obj.level);
      }
      return 0.5;
    };

    const shouldRecommendPlatform = (value: unknown): boolean => {
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value > 0;
      if (typeof value === 'string') {
        const lowered = value.toLowerCase();
        if (['no', 'none', 'skip', 'avoid', 'false'].includes(lowered)) return false;
        return true;
      }
      if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (typeof obj.recommended === 'boolean') return obj.recommended;
        if (typeof obj.enabled === 'boolean') return obj.enabled;
        if (typeof obj.include === 'boolean') return obj.include;
      }
      return true;
    };

    Object.entries(platformSuggestions).forEach(([platformKey, value]) => {
      if (!ALL_PLATFORMS.includes(platformKey as PlatformKey)) return;
      const rawPlatform = platformKey as PlatformKey;
      const platform = META_LINKED_PLATFORMS.includes(rawPlatform)
        ? META_PRIMARY_PLATFORM
        : rawPlatform;
      if (!allowedPlatformSet.has(platform) || !visiblePlatformSet.has(platform)) return;
      if (!shouldRecommendPlatform(value)) return;
      const confidence = normalizeConfidence(value);
      const existingIndex = candidateSuggestions.findIndex(
        (item) => item.platform === platform,
      );
      if (existingIndex >= 0) {
        if (confidence > candidateSuggestions[existingIndex].confidence) {
          candidateSuggestions[existingIndex].confidence = confidence;
        }
        return;
      }
      candidateSuggestions.push({ platform, confidence });
    });

    candidateSuggestions.sort((a, b) => b.confidence - a.confidence);

    if (candidateSuggestions.length > 0) {
      const suggestionNames = candidateSuggestions
        .slice(0, Math.min(candidateSuggestions.length, 3))
        .map(({ platform }) => platformNames[platform] || platform);
      toast.message(`AI suggests ${suggestionNames.join(', ')}`);

      const maxSelectable =
        subscriptionStatus.maxPlatforms === -1 || subscriptionStatus.maxPlatforms === undefined
          ? candidateSuggestions.length
          : subscriptionStatus.maxPlatforms;

      if (displaySelectedPlatforms.length === 0 && maxSelectable > 0) {
        const nextSelection = candidateSuggestions
          .map(({ platform }) => platform)
          .filter(
            (platform) => allowedPlatformSet.has(platform) && visiblePlatformSet.has(platform),
          )
          .slice(0, Math.min(maxSelectable, selectorAllowedPlatforms.length));
        if (nextSelection.length > 0) {
          updateSelectedPlatforms(nextSelection);
        }
      }
    }

    if (!selectedTemplateId && templateCatalog.length > 0) {
      const recommendedSet = new Set(candidateSuggestions.map(({ platform }) => platform));
      const matchedTemplate =
        candidateSuggestions.length > 0
          ? templateCatalog.find((template) =>
              recommendedSet.has(template.key.platform as PlatformKey),
            )
          : undefined;
      const templateToApply = matchedTemplate ?? templateCatalog[0];
      if (templateToApply) {
        void handleTemplateSelect(templateToApply.id);
      }
    }

    if (dedupedGeneratedImages.length > 0) {
      toast.message(
        `Added ${dedupedGeneratedImages.length} AI image${
          dedupedGeneratedImages.length === 1 ? '' : 's'
        } to your gallery`,
      );
    }

    if (result?.ai_unavailable) {
      toast.warning(
        `Used fallback template${result?.fallback_reason ? ` - ${result.fallback_reason}` : ''}`,
      );
    } else {
      toast.success('AI ad assets applied!');
    }

    if (parsedBudget === undefined || Number.isNaN(parsedBudget)) {
      toast.warning('AI did not provide a budget suggestion.');
    }
    if (!demographics || demographics.trim().length === 0) {
      toast.warning('AI did not provide audience demographics.');
    }
    if (typeof result?.impactPercentage === 'number') {
      toast.message(`Impact score: ${result.impactPercentage}%`);
    }
  };

  // Temporarily keep AI generation handler referenced until the modal returns.
  void handleAIGenerate;

  const hasAdvancedFeatures = subscriptionStatus.hasAdvancedFeatures;
  const hasAIGeneration = subscriptionStatus.hasAIGeneration;
  const isReadOnly = !canEditAds();
  const userPlanTier = subscriptionStatus.plan?.tier?.toLowerCase() ?? 'free';
  const canSelfPublish = !isAdmin && subscriptionStatus.isActive && userPlanTier !== 'free';
  const publishButtonDisabled =
    loading ||
    isReadOnly ||
    publishRequirementsMissing ||
    (requireConnectedAccountsForPublishing &&
      connectedBillingEnabled &&
      selectedPlatformBillingIssues.length > 0);

  return (
    <DashboardLayout
      title="Create New Ad"
      subtitle="Design and publish your advertisement"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setTemplateModalOpen(true)}>
            <Eye className="w-4 h-4 mr-2" />
            Browse Templates
          </Button>
          {hasAIGeneration && (
            <Button
              asChild
              variant="outline"
              className="bg-gradient-primary text-white border-0"
            >
              <Link to="/ai-generate">
                <Sparkles className="w-4 h-4 mr-2" />
                AI Generate
              </Link>
            </Button>
          )}
        </div>
      }
    >
      <div className="max-w-4xl mx-auto">
        {/* Removed px-4 py-8 as DashboardLayout handles padding */}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Form */}
          <div className="lg:col-span-2 space-y-6">
            {selectedTemplate && (
              <Card className="border-primary/30">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-2">
                    <span>Selected Template</span>
                    <Badge variant="secondary" className="bg-primary/10 text-primary">
                      {selectedTemplate.name}
                    </Badge>
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">{selectedTemplate.summary}</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  {isTemplateMediaLoading ? (
                    <div className="flex h-48 w-full flex-col items-center justify-center gap-3">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                      <span className="text-sm text-muted-foreground">Loading preview…</span>
                    </div>
                  ) : templateMediaQueue.length > 0 ? (
                    <div className="space-y-3">
                      {templateMediaQueue.map((asset) => (
                        <div key={asset.id} className="space-y-2">
                          <div className="aspect-video overflow-hidden rounded-lg border">
                            {asset.type === 'video' ? (
                              <video
                                controls
                                controlsList="nodownload"
                                className="h-full w-full object-cover"
                                src={asset.url}
                              >
                                Your browser does not support the video tag.
                              </video>
                            ) : (
                              <Image unoptimized width={1200} height={800}
                                src={asset.url}
                                alt={asset.title || 'Template media'}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <div className="flex items-center justify-between text-sm text-muted-foreground">
                            <span>{asset.title || 'Preview'}</span>
                            <span className="uppercase tracking-wide">{asset.type}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No preview assets are associated with this template.
                    </p>
                  )}
                  {(activeSourceLabel || activeTemplateState?.errorMessage) && (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      data-testid="selected-template-media-status"
                    >
                      {activeSourceLabel && (
                        <Badge variant="outline" data-testid="selected-template-media-source">
                          {activeSourceLabel}
                        </Badge>
                      )}
                      {activeTemplateState?.errorMessage && (
                        <Badge
                          variant="destructive"
                          data-testid="selected-template-media-error"
                          className="flex items-center gap-1"
                        >
                          <AlertCircle className="h-3 w-3" />
                          Preview unavailable
                        </Badge>
                      )}
                    </div>
                  )}
                  {activeTemplateState?.errorMessage && (
                    <p className="text-xs text-muted-foreground">
                      We couldn't load the AI-generated video preview. Showing fallback media
                      instead.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setTemplateModalOpen(true)}>
                      Change Template
                    </Button>
                    <Button variant="ghost" size="sm" onClick={handleTemplateClear}>
                      Clear Selection
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
            {/* Basic Information */}
            <Card>
              <CardHeader>
                <CardTitle>Basic Information</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Essential details for your advertisement
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Ad Title *</Label>
                  <Input
                    id="title"
                    placeholder="Enter your ad title"
                    value={formData.title}
                    onChange={(e) => handleInputChange('title', e.target.value)}
                    maxLength={AD_TITLE_MAX_LENGTH}
                  />
                  <p className="text-xs text-muted-foreground">
                    {formData.title.length}/{AD_TITLE_MAX_LENGTH} characters
                  </p>
                  {selectedPlatforms.includes('tiktok_ads') &&
                    formData.title.trim().length > 0 &&
                    tiktokCampaignNameStatus.state !== 'idle' && (
                      <div className="flex items-center gap-2 text-xs">
                        {tiktokCampaignNameStatus.state === 'checking' && (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                            <span className="text-muted-foreground">
                              Checking TikTok for existing campaigns...
                            </span>
                          </>
                        )}
                        {tiktokCampaignNameStatus.state === 'available' && (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                            <span className="text-emerald-600">
                              Campaign name is available on TikTok.
                            </span>
                          </>
                        )}
                        {tiktokCampaignNameStatus.state === 'exists' && (
                          <>
                            <AlertCircle className="h-3 w-3 text-amber-500" />
                            <span className="text-amber-600">
                              TikTok campaign name already exists
                              {tiktokCampaignNameStatus.campaignName
                                ? ` (${tiktokCampaignNameStatus.campaignName})`
                                : ''}
                              . Try a different title to avoid duplicates.
                            </span>
                          </>
                        )}
                        {tiktokCampaignNameStatus.state === 'error' && (
                          <>
                            <AlertCircle className="h-3 w-3 text-amber-500" />
                            <span className="text-amber-600">
                              {tiktokCampaignNameStatus.message}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  {validationErrors.title &&
                    validationErrors.title.map((err, idx) => (
                      <p key={idx} className="text-xs text-red-500">
                        {err}
                      </p>
                    ))}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description *</Label>
                  <Textarea
                    id="description"
                    placeholder="Describe your product or service"
                    value={formData.description}
                    onChange={(e) => handleInputChange('description', e.target.value)}
                    rows={4}
                    maxLength={AD_DESCRIPTION_MAX_LENGTH}
                  />
                  <p className="text-xs text-muted-foreground">
                    {formData.description.length}/{AD_DESCRIPTION_MAX_LENGTH} characters
                  </p>
                  {validationErrors.description &&
                    validationErrors.description.map((err, idx) => (
                      <p key={idx} className="text-xs text-red-500">
                        {err}
                      </p>
                    ))}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <Select
                    disabled={initialDataLoading}
                    value={formData.category_id}
                    onValueChange={(value) => handleInputChange('category_id', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {initialDataLoading && (
                    <p className="text-xs text-muted-foreground">Loading categories…</p>
                  )}
                  {initialDataError && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                      <span>{initialDataError}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void fetchInitialData()}
                        disabled={initialDataLoading}
                      >
                        Retry
                      </Button>
                    </div>
                  )}
                </div>
                {hasAdvancedFeatures ? (
                  <div className="space-y-2">
                    <Label>Campaign Objective<InfoTip term="objective" /></Label>
                    <Select
                      value={formData.objective}
                      onValueChange={(value) =>
                        handleInputChange('objective', value as CampaignObjective)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select an objective" />
                      </SelectTrigger>
                      <SelectContent>
                        {CAMPAIGN_OBJECTIVES.map((objective) => (
                          <SelectItem key={objective.value} value={objective.value}>
                            <div className="flex flex-col">
                              <span className="font-semibold">{objective.label}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Objectives help us tailor targeting, templates, and reporting for this campaign.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                    Campaign objectives are available on paid plans. Upgrade to choose awareness,
                    traffic, conversion, or lead goals tailored to your strategy.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="cta_text">Call-to-Action Text</Label>
                    <Input
                      id="cta_text"
                      placeholder="Learn More"
                      value={formData.cta_text}
                      onChange={(e) => handleInputChange('cta_text', e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cta_url">Call-to-Action URL</Label>
                    <Input
                      id="cta_url"
                      placeholder="https://your-website.com"
                      value={formData.cta_url}
                      onChange={(e) => handleInputChange('cta_url', e.target.value)}
                    />
                    {validationErrors.ctaUrl &&
                      validationErrors.ctaUrl.map((err, idx) => (
                        <p key={idx} className="text-xs text-red-500">
                          {err}
                        </p>
                      ))}
                  </div>
                </div>

                {(subscriptionStatus.isActive || isAdmin) && (
                  <div className="space-y-2">
                    <Label htmlFor="daily_budget">Daily Budget (USD)</Label>
                    <Input
                      id="daily_budget"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={formData.budget > 0 ? String(formData.budget) : ''}
                      onChange={(event) => {
                        const { value } = event.target;
                        if (value === '') {
                          handleInputChange('budget', 0);
                          return;
                        }
                        const parsed = Number(value);
                        const normalized = Number.isNaN(parsed)
                          ? 1
                          : Math.max(1, Math.floor(parsed));
                        handleInputChange('budget', normalized);
                      }}
                    />
                    <p className="text-xs text-muted-foreground">
                      This is sent to the platform and billed from your connected account when the ad
                      publishes.
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="services">Services/Products</Label>
                  <Input
                    id="services"
                    placeholder="Web design, Mobile apps, Consulting (comma separated)"
                    value={formData.services}
                    onChange={(e) => handleInputChange('services', e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Separate multiple services with commas
                  </p>
                </div>

                {/* Media Gallery */}
                <div className="space-y-2">
                  <Label>Ad Media</Label>
                  <ImageGallery
                    media={formData.media}
                    onMediaChange={(next) => handleInputChange('media', next)}
                    maxMedia={5}
                    className="w-full"
                  />
                  {validationErrors.imageUrl &&
                    validationErrors.imageUrl.map((err, idx) => (
                      <p key={idx} className="text-xs text-red-500">
                        {err}
                      </p>
                    ))}
                  {validationErrors.videoUrl &&
                    validationErrors.videoUrl.map((err, idx) => (
                      <p key={idx} className="text-xs text-red-500">
                        {err}
                      </p>
                    ))}
                  <p className="text-xs text-muted-foreground">
                    Upload up to 5 media items (images or MP4/WebM videos) to make your ad more
                    engaging (optional)
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Platform Publishing - Only for paid plans */}
            {hasVisiblePublishingPlatforms ? (
              subscriptionStatus.isActive || isAdmin ? (
                <Card>
                  <CardContent className="space-y-6">
                    <PlatformPublishingSelector
                      selectedPlatforms={selectorSelectedPlatforms}
                      onPlatformsChange={(platforms: string[]) =>
                        updateSelectedPlatforms(platforms as PlatformKey[])
                      }
                      maxPlatforms={subscriptionStatus.maxPlatforms}
                      allowedPlatforms={selectorAllowedPlatforms}
                      visiblePlatforms={selectorVisiblePlatforms}
                      connectedPlatforms={selectorConnectedPlatforms}
                      platformsLoading={platformAvailabilityLoading || socialConnectionsLoading}
                      defaultConnections={selectorPlatformDefaultConnections}
                      defaultConnectionsLoading={socialConnectionsLoading}
                      showBillingStatus={
                        requireConnectedAccountsForPublishing && connectedBillingEnabled
                      }
                      requireConnectedAccounts={requireConnectedAccountsForPublishing}
                    />

                    {displaySelectedPlatforms.map((platform) => {
                    const requirements = PLATFORM_REQUIREMENTS[platform];
                    const requiredFields = requirements?.requiredFields ?? [];
                    const targetingFields = PLATFORM_TARGETING_FIELDS[platform] ?? [];
                    const config = platformConfigs[platform] ?? ({} as PlatformConfig);
                    const startDate = config.startDate ?? '';
                    const endDate = config.endDate ?? '';
                    const scheduleSliderValue = getScheduleSliderValue(config);
                    const minStartDateTime = currentDateTimeMin;
                    const minEndDateTime =
                      startDate && startDate > minStartDateTime ? startDate : minStartDateTime;
                    const hasStart = Boolean(startDate);
                    const hasEnd = Boolean(endDate);
                    const startInFuture =
                      hasStart && new Date(startDate).getTime() > Date.now();
                    const scheduleValid =
                      hasStart &&
                      hasEnd &&
                      new Date(endDate).getTime() > new Date(startDate).getTime();
                    const requirementStatuses = requiredFields.map((field) => ({
                      field,
                      label: PLATFORM_FIELD_LABELS[field] || field,
                      satisfied: isRequiredFieldSatisfied(field),
                    }));
                    const targetingStatuses = targetingFields
                      .filter((field) => field.required)
                      .map((field) => ({
                        field: field.key,
                        label: field.label,
                        satisfied: isTargetingRequirementMet(platform, field),
                      }));
                    const scheduleStatuses = [
                      { field: 'startDate', label: 'Start date/time set', satisfied: hasStart },
                      {
                        field: 'startFuture',
                        label: 'Start occurs in the future',
                        satisfied: startInFuture,
                      },
                      { field: 'endDate', label: 'End date/time set', satisfied: hasEnd },
                      { field: 'range', label: 'End occurs after start', satisfied: scheduleValid },
                    ];
                    const scheduleHint = PLATFORM_SCHEDULE_GUIDELINES[platform];

                    const renderTargetingFieldInput = (field: PlatformTargetingField) => {
                      const currentValue = config?.[field.key];
                      const stringValue =
                        typeof currentValue === 'string'
                          ? currentValue
                          : currentValue !== undefined && currentValue !== null
                            ? String(currentValue)
                            : '';

                      if (field.key === 'locations' || field.key === 'interests') {
                        const tokens = tokenizeValue(stringValue);
                        const suggestions =
                          field.key === 'locations'
                            ? APPROVED_LOCATION_SUGGESTIONS[platform] || []
                            : AUDIENCE_INTEREST_SUGGESTIONS[platform] || [];

                        return (
                          <SuggestedTokenInput
                            values={tokens}
                            onChange={(next) =>
                              handlePlatformConfigChange(platform, field.key, formatTokens(next))
                            }
                            suggestions={suggestions}
                            placeholder={field.placeholder}
                            ariaLabel={`${field.label} for ${platformNames[platform] || platform}`}
                          />
                        );
                      }

                      switch (field.type) {
                        case 'number':
                          return (
                            <Input
                              type="number"
                              min={field.min}
                              max={field.max}
                              placeholder={field.placeholder}
                              value={stringValue}
                              onChange={(e) =>
                                handlePlatformConfigChange(platform, field.key, e.target.value)
                              }
                            />
                          );
                        case 'textarea':
                          return (
                            <Textarea
                              rows={3}
                              placeholder={field.placeholder}
                              value={stringValue}
                              onChange={(e) =>
                                handlePlatformConfigChange(platform, field.key, e.target.value)
                              }
                            />
                          );
                        case 'select': {
                          const defaultOption = field.options?.[0]?.value ?? '';
                          return (
                            <Select
                              value={stringValue || defaultOption}
                              onValueChange={(value) =>
                                handlePlatformConfigChange(platform, field.key, value)
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder={field.placeholder || 'Select option'} />
                              </SelectTrigger>
                              <SelectContent>
                                {(field.options || []).map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          );
                        }
                        case 'text':
                        default:
                          return (
                            <Input
                              placeholder={field.placeholder}
                              value={stringValue}
                              onChange={(e) =>
                                handlePlatformConfigChange(platform, field.key, e.target.value)
                              }
                            />
                          );
                      }
                    };

                    return (
                      <div key={platform} className="space-y-4 border-t pt-4">
                        <h4 className="font-medium">{platformNames[platform] || platform}</h4>
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="space-y-2">
                            <Label>Audience summary</Label>
                            <Input
                              placeholder="e.g. small businesses"
                              value={config.audience || ''}
                              onChange={(e) =>
                                handlePlatformConfigChange(platform, 'audience', e.target.value)
                              }
                            />
                            <p className="text-xs text-muted-foreground">
                              Summarise your ideal customer (optional).
                            </p>
                          </div>
                          <div className="space-y-2">
                            <Label>Placement / Ad Format<InfoTip term="placement" /></Label>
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
                                  {(() => {
                                    const selected = parsePlacementList(config.placement);
                                    if (!selected.length) {
                                      return 'Select placements';
                                    }
                                    const labels = selected.map((value) =>
                                      formatPlacementLabel(value),
                                    );
                                    if (labels.length <= 2) {
                                      return labels.join(', ');
                                    }
                                    return `${labels.slice(0, 2).join(', ')} +${labels.length - 2} more`;
                                  })()}
                                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50 overflow-hidden" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                                <Command>
                                  <CommandInput placeholder="Search placements..." />
                                  <CommandList>
                                    <CommandEmpty>No placements found.</CommandEmpty>
                                    <CommandGroup>
                                      {(placementOptions[platform] || []).map((option) => {
                                        const selectedValues = new Set(
                                          parsePlacementList(config.placement),
                                        );
                                        const isSelected = selectedValues.has(option.value);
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
                            <p className="text-xs text-muted-foreground">
                              Choose one or more placements. Multiple selections are stored as comma-separated
                              tags for publishing integrations.
                            </p>
                            {parsePlacementList(config.placement).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {parsePlacementList(config.placement).map((value) => (
                                  <Badge key={value} variant="secondary">
                                    {formatPlacementLabel(value)}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label>
                            Schedule range <span className="text-red-500">*</span>
                          </Label>
                          <div className="rounded-md border px-3 py-4">
                            <Slider
                              min={0}
                              max={SCHEDULE_SLIDER_MAX_DAYS}
                              step={1}
                              minStepsBetweenThumbs={SCHEDULE_SLIDER_MIN_SPAN_DAYS}
                              value={scheduleSliderValue}
                              onValueChange={(value) =>
                                handleScheduleSliderChange(platform, value)
                              }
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
                              min={minStartDateTime}
                              max={endDate && endDate > minStartDateTime ? endDate : undefined}
                              onChange={(e) =>
                                handleScheduleRangeChange(platform, 'startDate', e.target.value)
                              }
                            />
                            <span className="self-center text-center text-xs text-muted-foreground">
                              to
                            </span>
                            <Input
                              type="datetime-local"
                              value={endDate}
                              min={minEndDateTime}
                              onChange={(e) =>
                                handleScheduleRangeChange(platform, 'endDate', e.target.value)
                              }
                            />
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatScheduleDateTime(startDate)} to {formatScheduleDateTime(endDate)}
                          </div>
                        </div>
                        {scheduleHint && (
                          <p className="text-xs text-muted-foreground">
                            {scheduleHint} Times use your current timezone.
                          </p>
                        )}
                        {targetingFields.length > 0 && (
                          <div className="rounded-lg border bg-background/40 p-4 text-sm">
                            <div className="flex items-center gap-2 font-medium">
                              <MapPin className="h-4 w-4 text-primary" />
                              Audience & Targeting
                            </div>
                            <div className="mt-3 grid gap-4 md:grid-cols-2">
                              {targetingFields.map((field) => (
                                <div key={field.key as string} className="space-y-2">
                                  <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    {field.label}
                                    {field.required && <span className="text-red-500"> *</span>}
                                  </Label>
                                  {renderTargetingFieldInput(field)}
                                  {field.helper && (
                                    <p className="text-xs text-muted-foreground">{field.helper}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {requirements && (
                          <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                            <div className="flex items-center gap-2 font-medium">
                              <Globe className="h-4 w-4 text-primary" />
                              Platform requirements
                            </div>
                            <div className="mt-3 space-y-2">
                              {requirementStatuses.length > 0 ? (
                                requirementStatuses.map(({ field, label, satisfied }) => (
                                  <div
                                    key={field}
                                    className="flex items-center gap-2 text-xs sm:text-sm"
                                  >
                                    {satisfied ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                    ) : (
                                      <AlertCircle className="h-4 w-4 text-amber-500" />
                                    )}
                                    <span>
                                      {label}
                                      {field === 'imageUrl' && (
                                        <>
                                          {' '}
                                          - {requirements.imageAspectRatio} aspect ratio, min{' '}
                                          {requirements.imageMinWidth}x{requirements.imageMinHeight}
                                          px
                                        </>
                                      )}
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  No mandatory fields configured for this platform.
                                </p>
                              )}
                            </div>
                            {targetingStatuses.length > 0 && (
                              <div className="mt-4 space-y-2">
                                <div className="flex items-center gap-2 font-medium">
                                  <MapPin className="h-4 w-4 text-primary" />
                                  Targeting checks
                                </div>
                                {targetingStatuses.map(({ field, label, satisfied }) => (
                                  <div
                                    key={field as string}
                                    className="flex items-center gap-2 text-xs sm:text-sm"
                                  >
                                    {satisfied ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                    ) : (
                                      <AlertCircle className="h-4 w-4 text-amber-500" />
                                    )}
                                    <span>{label}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {scheduleStatuses.length > 0 && (
                              <div className="mt-4 space-y-2">
                                <div className="flex items-center gap-2 font-medium">
                                  <CalendarClock className="h-4 w-4 text-primary" />
                                  Schedule checks
                                </div>
                                {scheduleStatuses.map(({ field, label, satisfied }) => (
                                  <div
                                    key={field}
                                    className="flex items-center gap-2 text-xs sm:text-sm"
                                  >
                                    {satisfied ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                    ) : (
                                      <AlertCircle className="h-4 w-4 text-amber-500" />
                                    )}
                                    <span>{label}</span>
                                  </div>
                                ))}
                                {!scheduleValid && hasStart && hasEnd && (
                                  <p className="text-xs text-amber-600">
                                    End date must be later than the start date.
                                  </p>
                                )}
                                {hasStart && !startInFuture && (
                                  <p className="text-xs text-amber-600">
                                    Start date/time must be later than the current time.
                                  </p>
                                )}
                              </div>
                            )}
                            <div className="mt-4 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                              <div>Title limit: {requirements.titleMaxLength} characters</div>
                              <div>
                                Description limit: {requirements.descriptionMaxLength} characters
                              </div>
                              <div>Image ratio: {requirements.imageAspectRatio}</div>
                              <div>
                                Min image size: {requirements.imageMinWidth}x
                                {requirements.imageMinHeight}px
                              </div>
                              <div>
                                {requirements.supportsVideo
                                  ? 'Video uploads supported'
                                  : 'Image-only placements'}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                    })}
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Rocket className="w-5 h-5" />
                      Publishing Platforms
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Upgrade to unlock unlimited publishing across Meta, Google, TikTok, and YouTube
                    </p>
                  </CardHeader>
                  <CardContent>
                    <div className="text-center py-8">
                      <div className="bg-primary/10 rounded-full w-16 h-16 flex items-center justify-center mx-auto mb-4">
                        <Crown className="w-8 h-8 text-primary" />
                      </div>
                      <h3 className="text-lg font-medium mb-2">Premium Feature</h3>
                      <p className="text-muted-foreground mb-4">
                        Free plans publish to the Adverteese ads page only. Paid plans remove limits
                        and connect directly to partner platforms.
                      </p>
                      <Button onClick={() => navigate('/pricing')} className="bg-gradient-primary">
                        Upgrade Your Plan
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Rocket className="w-5 h-5" />
                    Publishing Platforms
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Your administrator has disabled publishing to partner platforms.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                    <p>Reach out to your administrator if you need access to publish off-platform.</p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Advanced Features - Only for premium plans */}
            {hasAdvancedFeatures && (
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Advanced Features</CardTitle>
                      <p className="text-sm text-muted-foreground">
                        Premium features for enhanced ads
                      </p>
                    </div>
                    <Badge variant="secondary" className="bg-primary/10 text-primary">
                      Premium
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="hours" className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                      <TabsTrigger value="hours">Business Hours</TabsTrigger>
                      <TabsTrigger value="social">Contact & Social</TabsTrigger>
                    </TabsList>

                    <TabsContent value="hours" className="space-y-4">
                      <div className="space-y-3">
                        {Object.entries(formData.business_hours).map(([day, hours]) => (
                          <div key={day} className="flex items-center space-x-1 lg:space-x-4">
                            <div className="w-20 text-sm font-medium capitalize">{day}</div>
                            <Switch
                              checked={!hours.closed}
                              onCheckedChange={(checked) =>
                                handleBusinessHours(day as Day, 'closed', !checked)
                              }
                            />
                            {!hours.closed && (
                              <>
                                <Input
                                  type="time"
                                  value={hours.open}
                                  onChange={(e) =>
                                    handleBusinessHours(day as Day, 'open', e.target.value)
                                  }
                                  className="w-32"
                                />
                                <span className="text-muted-foreground">to</span>
                                <Input
                                  type="time"
                                  value={hours.close}
                                  onChange={(e) =>
                                    handleBusinessHours(day as Day, 'close', e.target.value)
                                  }
                                  className="w-32"
                                />
                              </>
                            )}
                            {hours.closed && <span className="text-muted-foreground">Closed</span>}
                          </div>
                        ))}
                      </div>
                    </TabsContent>

                    <TabsContent value="social" className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="website">
                            <Globe className="w-4 h-4 inline mr-2" />
                            Website
                          </Label>
                          <Input
                            id="website"
                            placeholder="https://your-website.com"
                            value={formData.social_links.website}
                            onChange={(e) =>
                              handleInputChange('social_links.website', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="phone">
                            <Phone className="w-4 h-4 inline mr-2" />
                            Phone
                          </Label>
                          <Input
                            id="phone"
                            placeholder="+1 (555) 123-4567"
                            value={formData.social_links.phone}
                            onChange={(e) =>
                              handleInputChange('social_links.phone', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="email">
                            <Mail className="w-4 h-4 inline mr-2" />
                            Email
                          </Label>
                          <Input
                            id="email"
                            placeholder="contact@business.com"
                            value={formData.social_links.email}
                            onChange={(e) =>
                              handleInputChange('social_links.email', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="address">
                            <MapPin className="w-4 h-4 inline mr-2" />
                            Address
                          </Label>
                          <Input
                            id="address"
                            placeholder="123 Business St, City, State"
                            value={formData.social_links.address}
                            onChange={(e) =>
                              handleInputChange('social_links.address', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="facebook">
                            <Facebook className="w-4 h-4 inline mr-2" />
                            Facebook
                          </Label>
                          <Input
                            id="facebook"
                            placeholder="https://facebook.com/yourbusiness"
                            value={formData.social_links.facebook}
                            onChange={(e) =>
                              handleInputChange('social_links.facebook', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="x">
                            <XLogo className="w-4 h-4 inline mr-2" />X (formerly Twitter)
                          </Label>
                          <Input
                            id="x"
                            placeholder="https://x.com/yourbusiness"
                            value={formData.social_links.x}
                            onChange={(e) => handleInputChange('social_links.x', e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="instagram">
                            <Instagram className="w-4 h-4 inline mr-2" />
                            Instagram
                          </Label>
                          <Input
                            id="instagram"
                            placeholder="https://instagram.com/yourbusiness"
                            value={formData.social_links.instagram}
                            onChange={(e) =>
                              handleInputChange('social_links.instagram', e.target.value)
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="linkedin">
                            <Linkedin className="w-4 h-4 inline mr-2" />
                            LinkedIn
                          </Label>
                          <Input
                            id="linkedin"
                            placeholder="https://linkedin.com/company/yourbusiness"
                            value={formData.social_links.linkedin}
                            onChange={(e) =>
                              handleInputChange('social_links.linkedin', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Preview */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Eye className="w-5 h-5" />
                  Preview
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg p-4 space-y-3">
                  {previewMediaItem &&
                    (previewMediaItem.type === 'video' ? (
                      <video
                        src={previewMediaItem.url}
                        className="w-full h-32 object-cover rounded"
                        controls
                        muted
                        playsInline
                      />
                    ) : (
                      <Image unoptimized width={1200} height={800}
                        src={previewMediaItem.url}
                        alt="Ad preview"
                        className="w-full h-32 object-cover rounded"
                      />
                    ))}
                  <h3 className="font-semibold text-lg">{formData.title || 'Your Ad Title'}</h3>
                  <p className="text-muted-foreground">
                    {formData.description || 'Your ad description will appear here...'}
                  </p>
                  {formData.services && (
                    <div className="flex flex-wrap gap-1">
                      {formData.services.split(',').map(
                        (service, index) =>
                          service.trim() && (
                            <Badge key={index} variant="secondary" className="text-xs">
                              {service.trim()}
                            </Badge>
                          ),
                      )}
                    </div>
                  )}
                  <Button variant="outline" size="sm" className="w-full">
                    {formData.cta_text}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Actions */}
            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleSave('draft')}
                  disabled={loading || isReadOnly}
                >
                  <Save className="w-4 h-4 mr-2" />
                  Save as Draft
                </Button>

                {(isAdmin || canSelfPublish) && (
                  <>
                    {publishingBillingMode === 'platform_wallet' ? (
                      <div className="text-xs text-muted-foreground">
                        Enterprise publishing uses platform-managed credentials and reserves ad
                        spend from your wallet balance.
                      </div>
                    ) : connectedBillingEnabled ? (
                      <div className="text-xs text-muted-foreground">
                        Ad spend is billed by your connected platform account(s).
                      </div>
                    ) : null}
                    {publishRequirementsMissing && (
                      <p className="text-xs text-amber-600">
                        Add a daily budget and scheduling window to enable publishing.
                      </p>
                    )}
                    {requireConnectedAccountsForPublishing &&
                      connectedBillingEnabled &&
                      selectedPlatformBillingIssues.length > 0 && (
                      <p className="text-xs text-destructive">
                        Publishing requires a connected default account with verified billing for
                        each selected platform. Verify in Social Connections.
                      </p>
                      )}
                  </>
                )}

                {!isAdmin ? (
                  canSelfPublish ? (
                    <Button
                      className="w-full bg-gradient-primary"
                      onClick={() => handleSave('approved', true)}
                      disabled={publishButtonDisabled}
                    >
                      <Send className="w-4 h-4 mr-2" />
                      Publish &amp; Go Live
                    </Button>
                  ) : (
                    <Button
                      className="w-full bg-gradient-primary"
                      onClick={() => handleSave('pending_approval')}
                      disabled={loading || isReadOnly}
                    >
                      <Send className="w-4 h-4 mr-2" />
                      Submit for Approval
                    </Button>
                  )
                ) : (
                  <Button
                    className="w-full bg-gradient-primary"
                    onClick={() => handleSave('approved', true)}
                    disabled={publishButtonDisabled}
                  >
                    <Send className="w-4 h-4 mr-2" />
                    Create & Approve
                  </Button>
                )}

                {isReadOnly && (
                  <div className="p-3 bg-orange-50 border border-orange-200 rounded text-sm text-orange-700">
                    {getReadOnlyReason()}
                  </div>
                )}

                <p className="text-xs text-muted-foreground">
                  {isAdmin
                    ? 'Ads are automatically approved as admin'
                    : 'Ads require admin approval before going live'}
                </p>
              </CardContent>
            </Card>

            {/* Subscription Info */}
            {!hasAdvancedFeatures && !isAdmin && (
              <Card className="border-orange-200 bg-orange-50 dark:bg-orange-950 dark:border-orange-800">
                <CardHeader>
                  <CardTitle className="text-orange-800 dark:text-orange-200">
                    Upgrade Your Plan
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-orange-700 dark:text-orange-300 mb-3">
                    Unlock advanced features like business hours, social links, and more with a
                    premium subscription.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-orange-300 text-orange-700 hover:bg-orange-100"
                  >
                    Upgrade Now
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        <Dialog open={templateModalOpen} onOpenChange={setTemplateModalOpen}>
          <DialogContent
            data-testid="template-modal-content"
            className="w-full max-w-3xl sm:max-w-4xl lg:max-w-5xl max-h-[80vh] overflow-y-auto p-0"
          >
            <div className="grid gap-0">
              <DialogHeader className="space-y-2 px-6 pt-6">
                <DialogTitle>Media Templates</DialogTitle>
                <DialogDescription>
                  Render styled image variations and add them directly to your gallery.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-4 px-6 pb-6">
                <div className="space-y-3 rounded-lg border bg-background p-4">
                  <div className="grid gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="media-headline">Headline</Label>
                      <Input
                        id="media-headline"
                        value={formData.title}
                        onChange={(event) => handleInputChange('title', event.target.value)}
                        placeholder="Your flagship offer"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="media-description">Supporting copy</Label>
                      <Textarea
                        id="media-description"
                        value={formData.description}
                        onChange={(event) => handleInputChange('description', event.target.value)}
                        rows={4}
                        placeholder="Share a punchy value proposition or campaign hook."
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="media-cta">Call to action</Label>
                      <Input
                        id="media-cta"
                        value={formData.cta_text}
                        onChange={(event) => handleInputChange('cta_text', event.target.value)}
                        placeholder="Book your demo"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">These values sync with your ad form. Updates here will also reflect in the main form.</p>
                </div>

                <div className="space-y-3 rounded-lg border bg-background p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Label className="text-sm font-semibold">Template size</Label>
                    <Tabs value={mediaTemplateFormat} onValueChange={(value) => setMediaTemplateFormat(value as MediaTemplateFormat)} className="w-full sm:w-auto">
                      <TabsList className="flex h-auto items-center gap-2 rounded-full border border-border bg-muted p-1 text-xs font-medium uppercase tracking-[0.2em]">
                        {availableImageFormats.map((format) => (
                          <TabsTrigger key={format} value={format} className="rounded-full px-3 py-2 text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
                            {formatLabels[format]}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="media-brand-color">Brand color</Label>
                      <div className="flex flex-wrap items-center gap-3">
                        <Input
                          id="media-brand-color"
                          type="color"
                          value={mediaTemplateBrandColor}
                          onChange={(event) => setMediaTemplateBrandColor(event.target.value)}
                          className="h-10 w-14 cursor-pointer border"
                          aria-label="Select brand color"
                        />
                        <Input
                          value={mediaTemplateBrandColor}
                          onChange={(event) => setMediaTemplateBrandColor(event.target.value)}
                          className="w-28 uppercase"
                          aria-label="Brand color hex"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="media-text-color">Text color</Label>
                      <div className="flex flex-wrap items-center gap-3">
                        <Input
                          id="media-text-color"
                          type="color"
                          value={mediaTemplateTextColor}
                          onChange={(event) => setMediaTemplateTextColor(event.target.value)}
                          className="h-10 w-14 cursor-pointer border"
                          aria-label="Select text color"
                        />
                        <Input
                          value={mediaTemplateTextColor}
                          onChange={(event) => setMediaTemplateTextColor(event.target.value)}
                          className="w-28 uppercase"
                          aria-label="Text color hex"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="media-background-fit">Image fit</Label>
                      <Select
                        value={mediaTemplateBackgroundFit}
                        onValueChange={(value) => setMediaTemplateBackgroundFit(value as BackgroundFit)}
                      >
                        <SelectTrigger id="media-background-fit">
                          <SelectValue placeholder="Select fit" />
                        </SelectTrigger>
                        <SelectContent>
                          {BACKGROUND_FIT_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="media-background-position">Image focus</Label>
                      <Select
                        value={mediaTemplateBackgroundPosition}
                        onValueChange={(value) => setMediaTemplateBackgroundPosition(value as BackgroundPosition)}
                      >
                        <SelectTrigger id="media-background-position">
                          <SelectValue placeholder="Select focus" />
                        </SelectTrigger>
                        <SelectContent>
                          {BACKGROUND_POSITION_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="media-hero-upload">Hero image</Label>
                    <Input
                      id="media-hero-upload"
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => handleTemplateAssetUpload(event, 'hero')}
                    />
                    <p className="text-xs text-muted-foreground">Recommended minimum 1200px on the longest side. Max 4MB.</p>
                    {mediaTemplateHeroDataUrl ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setMediaTemplateHeroDataUrl(null)}
                        className="h-8 w-fit px-3 text-xs"
                      >
                        Remove hero image
                      </Button>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="media-logo-upload">Logo</Label>
                    <Input
                      id="media-logo-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml"
                      onChange={(event) => handleTemplateAssetUpload(event, 'logo')}
                    />
                    <p className="text-xs text-muted-foreground">SVG or transparent PNG works best.</p>
                    {mediaTemplateLogoDataUrl ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setMediaTemplateLogoDataUrl(null)}
                        className="h-8 w-fit px-3 text-xs"
                      >
                        Remove logo
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Image templates reuse your current ad headline, description, and CTA. Update the form or styling controls here to refresh previews instantly.
                  </p>
                </div>

                <ScrollArea className="w-full">
                  <div className="grid gap-4 pb-2 pr-2 sm:grid-cols-2 sm:pb-0 sm:pr-0">
                    {mediaImageTemplates.map((template) => {
                      const loading = mediaTemplateLoading[template.id];
                      const ratio = getPreviewSizing(mediaTemplateFormat, {
                        isExpanded: false,
                      }).aspectRatio;
                      const sizedTemplate: MediaTemplateDefinition = {
                        ...template,
                        format: mediaTemplateFormat,
                      };
                      return (
                        <Card key={template.id} className="flex flex-col overflow-hidden border">
                          <div className="relative overflow-hidden rounded-lg border bg-muted">
                            <AspectRatio ratio={ratio}>
                              <div
                                className="h-full w-full bg-muted"
                                ref={(node) => {
                                  imageTemplateRefs.current[template.id] = node;
                                }}
                              >
                                <ImageTemplatePreview template={sizedTemplate} inputs={mediaTemplateInputs} />
                              </div>
                            </AspectRatio>
                          </div>
                          <CardHeader>
                            <CardTitle className="text-base">{template.name}</CardTitle>
                            <p className="text-sm text-muted-foreground">{template.description}</p>
                          </CardHeader>
                          <CardContent className="mt-auto space-y-3">
                            <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
                              <Badge variant="outline">{formatLabels[mediaTemplateFormat]}</Badge>
                              <Badge variant="outline">Image</Badge>
                            </div>
                            <Button
                              className="w-full"
                              variant="outline"
                              onClick={() => void handleGenerateImageTemplate(sizedTemplate)}
                              disabled={loading}
                            >
                              {loading ? (
                                <span className="flex items-center justify-center gap-2">
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  Generating...
                                </span>
                              ) : (
                                'Add Image to Gallery'
                              )}
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </ScrollArea>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <PublishProgressModal
          open={publishProgressOpen}
          adTitle={publishProgressAdTitle || formData.title || 'Ad publish progress'}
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

export default CreateAd;
