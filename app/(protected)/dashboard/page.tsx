'use client';

import { InfoTip } from '@/components/ui/info-tip';
import Image from 'next/image';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { StatCard } from '@/components/dashboard/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  CreditCard,
  Eye,
  MousePointer,
  TrendingUp,
  Plus,
  Target,
  Mail,
  Wallet2,
  Sparkles,
} from 'lucide-react';
import { Link } from '@/lib/navigation';
import { toast } from 'sonner';
import SmartNotifications from '@/components/smart/SmartNotifications';
// Real-time metrics component defined below. We previously imported
// RealTimeMetrics from '@/components/ads/RealTimeMetrics', but the file
// isn't present in this repository. To provide real-time analytics across
// publishing platforms, we define an in-file component that subscribes to
// changes on the `ad_platform_metrics` table and aggregates performance
// metrics for all of the user's ads grouped by platform. This ensures
// that metrics from Facebook, Instagram, Google, TikTok and YouTube are
// visible on the dashboard as soon as new data arrives.
import { calculateClickRate } from '@/utils/metrics';
import logger from '@/lib/logger';
import { useCurrencyConverter } from '@/hooks/useCurrencyConverter';
import { useAdCredits } from '@/hooks/useAdCredits';
import { useAICredits, AI_CREDIT_COSTS } from '@/hooks/useAICredits';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import {
  extractCountriesFromMetadata,
  extractRegionsFromMetadata,
  extractLocationsFromMetadata,
} from '@/utils/platformMetadata';
import type { AppProtectedDashboardPageAd as Ad, AppProtectedDashboardPagePlatformMetricSummary as PlatformMetricSummary, AppProtectedDashboardPagePublicationRecord as PublicationRecord, AppProtectedDashboardPageGeoGranularity as GeoGranularity, AppProtectedDashboardPageGeoDistributionEntry as GeoDistributionEntry, AppProtectedDashboardPageAdditionalMetricsPayload as AdditionalMetricsPayload, AppProtectedDashboardPagePerformanceBreakdownEntry as PerformanceBreakdownEntry, AppProtectedDashboardPageGeoPlatformBreakdown as GeoPlatformBreakdown, AppProtectedDashboardPageStatChipProps as StatChipProps, AppProtectedDashboardPageEmptyMetricStateProps as EmptyMetricStateProps } from '@/types/pages/protected-dashboard';


const regionNameFormatter =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames !== 'undefined'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

const formatCountryName = (value: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) return value;
  if (/^[A-Za-z]{2,3}$/.test(trimmed) && regionNameFormatter) {
    try {
      const resolved = regionNameFormatter.of(trimmed.toUpperCase());
      if (resolved) {
        return resolved;
      }
    } catch {
      // ignore invalid region codes
    }
  }
  return trimmed;
};

const formatLocationLabel = (value: string, granularity: GeoGranularity): string => {
  if (granularity === 'country') {
    return formatCountryName(value);
  }
  const trimmed = value?.trim();
  return trimmed.length > 0 ? trimmed : value;
};

const normalizeCountryToken = (value: string): string =>
  value
    ? value
        .toString()
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '')
    : '';

const deriveCountryTokens = (country: string): string[] => {
  const tokens = new Set<string>();
  const trimmed = country?.trim();
  if (!trimmed) return [];
  tokens.add(normalizeCountryToken(trimmed));
  if (trimmed.length <= 3) {
    const upper = trimmed.toUpperCase();
    tokens.add(normalizeCountryToken(upper));
    if (upper.length === 2 && regionNameFormatter) {
      try {
        const regionName = regionNameFormatter.of(upper);
        if (regionName) {
          tokens.add(normalizeCountryToken(regionName));
        }
      } catch {
        // Ignore unsupported region codes
      }
    }
  }
  return Array.from(tokens).filter(Boolean);
};

const GENERIC_LOCATION_TOKENS = new Set(['unspecifiedaudience', 'alllocations', 'allregions']);
const NON_GEO_LOCATION_TOKENS = new Set([
  'home',
  'recent',
  'feed',
  'stories',
  'story',
  'reels',
  'explore',
  'search',
  'instream',
  'marketplace',
  'rightcolumn',
  'unknown',
  'unknownlocation',
  'unknownregion',
  'notset',
  'na',
  'null',
  'undefined',
]);

const isGenericLocationLabel = (label: string): boolean => GENERIC_LOCATION_TOKENS.has(normalizeCountryToken(label));
const isPlaceholderLocationLabel = (label: string): boolean =>
  GENERIC_LOCATION_TOKENS.has(normalizeCountryToken(label));
const isNumericLocationLabel = (label: string): boolean => /^\d{3,}$/.test(label.replace(/\s+/g, ''));
const isLikelyGeographicLabel = (label: string, granularity: GeoGranularity): boolean => {
  const trimmed = label?.trim();
  if (!trimmed) return false;
  const normalized = normalizeCountryToken(trimmed);
  if (!normalized) return false;
  if (isPlaceholderLocationLabel(trimmed)) return false;
  if (NON_GEO_LOCATION_TOKENS.has(normalized)) return false;
  if (isNumericLocationLabel(trimmed)) return false;
  if (granularity === 'country' && /^[A-Za-z]{2,3}$/.test(trimmed)) return true;
  return /\p{L}/u.test(trimmed);
};

const locationMatchesCountry = (location: string, country: string): boolean => {
  const countryTokens = deriveCountryTokens(country);
  if (!countryTokens.length) return false;
  const locationTokens = location
    .split(/[,/|]/)
    .map((segment) => normalizeCountryToken(segment))
    .filter(Boolean);
  return locationTokens.some((token) => countryTokens.includes(token));
};

const getCountrySpecificLocations = (locations: string[], country: string): string[] => {
  if (!locations.length) return [];
  if (isGenericLocationLabel(country)) {
    return locations;
  }
  return locations.filter((location) => locationMatchesCountry(location, country));
};

const normalizeMetadataRecord = (value: unknown): Record<string, unknown> | null => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
};

const getMetadataFromAdditionalMetrics = (
  additionalMetrics: AdditionalMetricsPayload | null | undefined,
): Record<string, unknown> | null => {
  const raw = additionalMetrics?.raw;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const rawRecord = raw as Record<string, unknown>;
  const fallback: Record<string, unknown> = {};
  const targeting = normalizeMetadataRecord(rawRecord.targeting);
  if (targeting) {
    fallback.targeting = targeting;
  }
  if (typeof rawRecord.region === 'string' && rawRecord.region.trim().length > 0) {
    fallback.region = rawRecord.region;
  }
  if (Array.isArray(rawRecord.locations) && rawRecord.locations.length > 0) {
    fallback.locations = rawRecord.locations;
  }
  const performance = normalizeMetadataRecord(rawRecord.performance);
  if (performance) {
    fallback.performance = performance;
  }
  return Object.keys(fallback).length > 0 ? fallback : null;
};

const mergeMetadataSources = (
  publicationMetadata: Record<string, unknown> | null | undefined,
  metricsMetadata: Record<string, unknown> | null,
): Record<string, unknown> | null => {
  const primary = normalizeMetadataRecord(publicationMetadata);
  if (primary && metricsMetadata) {
    return { ...metricsMetadata, ...primary };
  }
  return primary ?? metricsMetadata ?? null;
};

const parseMetricValue = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const normalized = Number(value.replace(/,/g, ''));
    if (Number.isFinite(normalized)) {
      return normalized;
    }
  }
  return 0;
};

const extractPerformanceBreakdown = (
  metadata: Record<string, unknown> | null | undefined,
): PerformanceBreakdownEntry[] => {
  const performance = normalizeMetadataRecord(metadata?.performance);
  const breakdown = performance?.breakdown;
  if (!Array.isArray(breakdown)) {
    return [];
  }
  return breakdown
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const record = entry as Record<string, unknown>;
      const city = typeof record.city === 'string' && record.city.trim().length > 0 ? record.city : null;
      const region = typeof record.region === 'string' && record.region.trim().length > 0 ? record.region : null;
      const country =
        typeof record.country === 'string' && record.country.trim().length > 0 ? record.country : null;
      const label = city ?? region ?? country;
      const level: GeoGranularity | null = city ? 'city' : region ? 'region' : country ? 'country' : null;
      if (!label || !level) return null;
      return {
        label,
        level,
        impressions: parseMetricValue(record.impressions),
        clicks: parseMetricValue(record.clicks),
        spend: parseMetricValue(record.spend),
        reach: parseMetricValue(record.reach),
      };
    })
    .filter((entry): entry is PerformanceBreakdownEntry => Boolean(entry));
};

const SUPPORTED_PLATFORM_KEYS: Record<string, string> = {
  google_ads: 'Google',
  facebook_ads: 'Facebook',
  instagram_ads: 'Instagram',
  tiktok_ads: 'TikTok',
  youtube_ads: 'YouTube',
};

const getPlatformLabel = (platform?: string | null): string | null => {
  if (!platform) return null;
  return SUPPORTED_PLATFORM_KEYS[platform as keyof typeof SUPPORTED_PLATFORM_KEYS] ?? platform;
};

const buildInFilter = (column: string, values: string[]): string | null => {
  const filtered = values
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .map((value) => `"${value.replace(/"/g, '\\"')}"`);
  if (filtered.length === 0) return null;
  return `${column}=in.(${filtered.join(',')})`;
};

/**
 * RealTimeMetrics aggregates performance metrics across all of a user's ads for each
 * supported publishing platform. It fetches ad IDs belonging to the user,
 * reads from lightweight "current" metrics tables, and subscribes to table
 * changes so updates appear in real time without full-data refetches.
 */
const RealTimeMetrics: React.FC<{ userId: string }> = ({ userId }) => {
  const [platformMetrics, setPlatformMetrics] = useState<Record<string, PlatformMetricSummary>>({});
  const [platformFreshness, setPlatformFreshness] = useState<
    Record<string, { lastFetchedAt: string | null; isStale: boolean }>
  >({});
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [geoDistribution, setGeoDistribution] = useState<GeoDistributionEntry[]>([]);
  const [geoPlatformFilter, setGeoPlatformFilter] = useState<'all' | string>('all');
  const [geoAdFilter, setGeoAdFilter] = useState<'all' | string>('all');
  const [geoGranularity, setGeoGranularity] = useState<GeoGranularity>('country');
  const [adsList, setAdsList] = useState<Array<{ id: string; title: string }>>([]);
  const [trackedAdIds, setTrackedAdIds] = useState<string[]>([]);
  const metricsChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const geoChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const adsChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const adOptions = useMemo(() => {
    const geoAdIds = new Set(geoDistribution.map((entry) => entry.adId));
    return adsList.map((ad) => ({
      ...ad,
      hasData: geoAdIds.has(ad.id),
    }));
  }, [adsList, geoDistribution]);

  const availableGeoPlatforms = useMemo(() => {
    const platforms = new Set<string>();
    geoDistribution.forEach((entry) => entry.platforms.forEach((platform) => platforms.add(platform)));
    return Array.from(platforms).sort();
  }, [geoDistribution]);

  const filteredGeoDistribution = useMemo(
    () =>
      geoDistribution.filter((entry) =>
        (geoPlatformFilter === 'all' ? true : entry.platforms.includes(geoPlatformFilter)) &&
        (geoAdFilter === 'all' ? true : entry.adId === geoAdFilter),
      ),
    [geoDistribution, geoPlatformFilter, geoAdFilter],
  );

  const geoDisplayDistribution = useMemo(() => {
    if (geoPlatformFilter === 'all') {
      return filteredGeoDistribution;
    }
    return filteredGeoDistribution
      .map((entry) => {
        const platformDetail = entry.platformDetails.find(
          (detail) => detail.platform === geoPlatformFilter,
        );
        if (!platformDetail) {
          return null;
        }
        const platformLocations = platformDetail.locations;
        const hasLocationWarning =
          platformLocations.length === 0 ||
          platformLocations.every((loc) => isPlaceholderLocationLabel(loc));
        return {
          ...entry,
          impressions: platformDetail.impressions,
          clicks: platformDetail.clicks,
          spend: platformDetail.spend,
          reach: platformDetail.reach,
          ctr: platformDetail.ctr,
          locations: platformLocations,
          platforms: [platformDetail.platform],
          platformDetails: [platformDetail],
          hasLocationWarning,
        };
      })
      .filter((entry): entry is GeoDistributionEntry => entry !== null);
  }, [filteredGeoDistribution, geoPlatformFilter]);

  useEffect(() => {
    if (geoPlatformFilter !== 'all' && !availableGeoPlatforms.includes(geoPlatformFilter)) {
      setGeoPlatformFilter('all');
    }
  }, [availableGeoPlatforms, geoPlatformFilter]);

  useEffect(() => {
    if (geoAdFilter !== 'all' && !adOptions.some((ad) => ad.id === geoAdFilter)) {
      setGeoAdFilter('all');
    }
  }, [adOptions, geoAdFilter]);

  const refreshPlatformMetricsForAdIds = useCallback(async (adIds: string[]) => {
    if (adIds.length === 0) {
      setPlatformMetrics({});
      setPlatformFreshness({});
      setLastUpdated(null);
      return;
    }

    const { data: metricRows, error: metricsError } = await supabase
      .from('ad_platform_metrics_current')
      .select('ad_id, platform, impressions, clicks, spend, revenue, conversions, reach, ctr, cpc, fetched_at')
      .in('ad_id', adIds);

    if (metricsError) {
      logger.warn('RealTimeMetrics: failed to fetch current platform metrics', metricsError);
      return;
    }

    const aggregates: Record<string, PlatformMetricSummary> = {};
    Object.keys(SUPPORTED_PLATFORM_KEYS).forEach((plat) => {
      aggregates[plat] = {
        impressions: 0,
        clicks: 0,
        spend: 0,
        revenue: 0,
        conversions: 0,
        reach: 0,
        ctr: 0,
        cpc: 0,
      };
    });

    for (const row of metricRows || []) {
      const platform = row.platform as keyof typeof SUPPORTED_PLATFORM_KEYS;
      if (!(platform in aggregates)) continue;
      aggregates[platform].impressions += row.impressions ?? 0;
      aggregates[platform].clicks += row.clicks ?? 0;
      aggregates[platform].spend += row.spend ?? 0;
      aggregates[platform].revenue += row.revenue ?? 0;
      aggregates[platform].conversions += row.conversions ?? 0;
      aggregates[platform].reach += row.reach ?? 0;
      aggregates[platform].ctr += row.ctr ?? 0;
      aggregates[platform].cpc += row.cpc ?? 0;
    }

    Object.keys(aggregates).forEach((platform) => {
      const count = (metricRows || []).filter((row) => row.platform === platform).length;
      if (count > 0) {
        aggregates[platform].ctr = aggregates[platform].ctr / count;
        aggregates[platform].cpc = aggregates[platform].cpc / count;
      }
    });

    const freshnessByPlatform: Record<string, { lastFetchedAt: string | null; isStale: boolean }> = {};
    const staleThresholdMs = 15 * 60 * 1000;
    Object.keys(SUPPORTED_PLATFORM_KEYS).forEach((platform) => {
      const latestByPlatform = (metricRows || []).reduce((latest, row) => {
        if (row.platform !== platform || !row.fetched_at) return latest;
        const timestamp = new Date(row.fetched_at).getTime();
        return timestamp > latest ? timestamp : latest;
      }, 0);
      const iso = latestByPlatform > 0 ? new Date(latestByPlatform).toISOString() : null;
      freshnessByPlatform[platform] = {
        lastFetchedAt: iso,
        isStale: latestByPlatform > 0 ? Date.now() - latestByPlatform > staleThresholdMs : true,
      };
    });

    const latestTimestamp = (metricRows || []).reduce((latest, row) => {
      const fetchedAt = row?.fetched_at ? new Date(row.fetched_at).getTime() : 0;
      return fetchedAt > latest ? fetchedAt : latest;
    }, 0);

    setLastUpdated(latestTimestamp ? new Date(latestTimestamp).toISOString() : null);
    setPlatformMetrics(aggregates);
    setPlatformFreshness(freshnessByPlatform);
  }, []);

  const refreshGeoDistributionForAdIds = useCallback(
    async (adIds: string[], adTitleMap: Map<string, string>) => {
      if (adIds.length === 0) {
        setGeoDistribution([]);
        return;
      }

      const { data: geoRows, error: geoError } = await supabase
        .from('ad_platform_geo_metrics_current')
        .select(
          'ad_id, platform, location_type, location_label, impressions, clicks, spend, reach, ctr, locations',
        )
        .in('ad_id', adIds)
        .eq('location_type', geoGranularity);

      if (geoError) {
        logger.warn('RealTimeMetrics: failed to fetch geo metrics', geoError);
        return;
      }

      const geoTotals: Record<
        string,
        {
          adId: string;
          adTitle: string;
          location: string;
          locationType: GeoGranularity;
          impressions: number;
          clicks: number;
          spend: number;
          reach: number;
          platforms: Set<string>;
          regions: Set<string>;
          locations: Set<string>;
          platformBreakdown: Record<string, GeoPlatformBreakdown>;
        }
      > = {};

      const ensureGeoEntry = (
        adId: string,
        adTitle: string,
        location: string,
        locationType: GeoGranularity,
      ) => {
        const key = `${adId}:${locationType}:${location}`;
        if (!geoTotals[key]) {
          geoTotals[key] = {
            adId,
            adTitle,
            location,
            locationType,
            impressions: 0,
            clicks: 0,
            spend: 0,
            reach: 0,
            platforms: new Set<string>(),
            regions: new Set<string>(),
            locations: new Set<string>(),
            platformBreakdown: {},
          };
        }
        return geoTotals[key];
      };

      const addPlatformBreakdown = (
        entry: (typeof geoTotals)[string],
        platformLabel: string | null,
        increment: { impressions: number; clicks: number; spend: number; reach: number },
        locationList: string[],
      ) => {
        if (!platformLabel) return;
        entry.platforms.add(platformLabel);
        if (!entry.platformBreakdown[platformLabel]) {
          entry.platformBreakdown[platformLabel] = {
            impressions: 0,
            clicks: 0,
            spend: 0,
            reach: 0,
            locations: new Set<string>(),
          };
        }
        const platformEntry = entry.platformBreakdown[platformLabel];
        platformEntry.impressions += increment.impressions;
        platformEntry.clicks += increment.clicks;
        platformEntry.spend += increment.spend;
        platformEntry.reach += increment.reach;
        locationList.forEach((location) => platformEntry.locations.add(location));
      };

      for (const row of geoRows || []) {
        const adId = row.ad_id ?? null;
        if (!adId) continue;
        const rawLocation =
          typeof row.location_label === 'string' && row.location_label.trim().length > 0
            ? row.location_label.trim()
            : 'Unspecified location';
        const formattedPrimaryLocation = formatLocationLabel(rawLocation, geoGranularity);
        const adTitle = adTitleMap.get(adId) ?? 'Untitled Ad';
        const increment = {
          impressions: row.impressions ?? 0,
          clicks: row.clicks ?? 0,
          spend: row.spend ?? 0,
          reach: row.reach ?? 0,
        };
        const platformLabel = getPlatformLabel(row.platform as string);
        const locationListRaw =
          Array.isArray(row.locations) && row.locations.length > 0
            ? row.locations.filter((value): value is string => typeof value === 'string' && value.length > 0)
            : [formattedPrimaryLocation];
        const locationList = locationListRaw
          .map((value) => formatLocationLabel(value, geoGranularity))
          .filter((value) => isLikelyGeographicLabel(value, geoGranularity));
        if (
          locationList.length === 0 &&
          isLikelyGeographicLabel(formattedPrimaryLocation, geoGranularity)
        ) {
          locationList.push(formattedPrimaryLocation);
        }
        if (locationList.length === 0) {
          continue;
        }
        const location = isLikelyGeographicLabel(formattedPrimaryLocation, geoGranularity)
          ? formattedPrimaryLocation
          : locationList[0];
        const entry = ensureGeoEntry(adId, adTitle, location, geoGranularity);

        entry.impressions += increment.impressions;
        entry.clicks += increment.clicks;
        entry.spend += increment.spend;
        entry.reach += increment.reach;

        addPlatformBreakdown(entry, platformLabel, increment, locationList);
        locationList.forEach((value) => entry.locations.add(value));

        if (geoGranularity === 'region') {
          entry.regions.add(location);
        } else if (geoGranularity === 'country') {
          entry.regions.add(location);
          entry.locations.add(location);
        }
      }

      const geoEntries = Object.values(geoTotals)
        .map((data) => {
          const locationsArray = Array.from(data.locations);
          const platformDetails = Object.entries(data.platformBreakdown)
            .map(([platform, detail]) => ({
              platform,
              impressions: detail.impressions,
              clicks: detail.clicks,
              spend: detail.spend,
              reach: detail.reach,
              locations: Array.from(detail.locations),
              ctr: detail.impressions > 0 ? (detail.clicks / detail.impressions) * 100 : 0,
            }))
            .sort((a, b) => b.impressions - a.impressions);
          const hasLocationWarning =
            locationsArray.length === 0 ||
            locationsArray.every((loc) => isPlaceholderLocationLabel(loc));
          return {
            adId: data.adId,
            adTitle: data.adTitle,
            location: data.location,
            locationType: data.locationType,
            impressions: data.impressions,
            clicks: data.clicks,
            spend: data.spend,
            reach: data.reach,
            ctr: data.impressions > 0 ? (data.clicks / data.impressions) * 100 : 0,
            platforms: Array.from(data.platforms),
            regions: Array.from(data.regions),
            locations: locationsArray,
            platformDetails,
            hasLocationWarning,
          };
        })
        .sort((a, b) => b.impressions - a.impressions);

      setGeoDistribution(geoEntries);
    },
    [geoGranularity],
  );

  const fetchAggregatedMetrics = useCallback(async () => {
    if (!userId) {
      setPlatformMetrics({});
      setLastUpdated(null);
      setGeoDistribution([]);
      setTrackedAdIds([]);
      return;
    }

    const { data: adRows, error: adsError } = await supabase
      .from('ads')
      .select('id, title')
      .eq('user_id', userId);

    if (adsError) {
      logger.warn('RealTimeMetrics: failed to fetch ads for user', adsError);
      setPlatformMetrics({});
      setGeoDistribution([]);
      setTrackedAdIds([]);
      return;
    }

    const adIds = Array.from(new Set((adRows || []).map((row) => row.id)));
    const normalizedAds =
      (adRows || []).map((row) => ({
        id: row.id,
        title: (row as { title?: string }).title ?? 'Untitled Ad',
      }));
    const adTitleMap = new Map<string, string>(normalizedAds.map((ad) => [ad.id, ad.title]));

    setAdsList(normalizedAds);
    setTrackedAdIds((prev) => {
      const prevSet = new Set(prev);
      const nextSet = new Set(adIds);
      if (prevSet.size === nextSet.size && Array.from(nextSet).every((id) => prevSet.has(id))) {
        return prev;
      }
      return Array.from(nextSet);
    });

    if (adIds.length === 0) {
      setPlatformMetrics({});
      setLastUpdated(null);
      setGeoDistribution([]);
      return;
    }

    await Promise.all([
      refreshPlatformMetricsForAdIds(adIds),
      refreshGeoDistributionForAdIds(adIds, adTitleMap),
    ]);
  }, [refreshGeoDistributionForAdIds, refreshPlatformMetricsForAdIds, userId]);

  useEffect(() => {
    fetchAggregatedMetrics();
  }, [fetchAggregatedMetrics]);

  useEffect(() => {
    if (adsChannelRef.current) {
      supabase.removeChannel(adsChannelRef.current);
      adsChannelRef.current = null;
    }
    if (!userId) {
      return () => undefined;
    }
    const channel = supabase
      .channel(`realtime-ads-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ads', filter: `user_id=eq.${userId}` },
        () => {
          fetchAggregatedMetrics();
        },
      )
      .subscribe();
    adsChannelRef.current = channel;
    return () => {
      if (adsChannelRef.current) {
        supabase.removeChannel(adsChannelRef.current);
      }
    };
  }, [fetchAggregatedMetrics, userId]);

  useEffect(() => {
    if (metricsChannelRef.current) {
      supabase.removeChannel(metricsChannelRef.current);
      metricsChannelRef.current = null;
    }
    if (!userId) {
      return () => undefined;
    }
    const filter = buildInFilter('ad_id', trackedAdIds);
    if (!filter) {
      return () => undefined;
    }
    // Subscribe only to the user's tracked ad IDs to avoid unrelated churn.
    const channel = supabase
      .channel(`realtime-metrics-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ad_platform_metrics_current', filter },
        () => {
          void refreshPlatformMetricsForAdIds(trackedAdIds);
        },
      )
      .subscribe();
    metricsChannelRef.current = channel;
    return () => {
      if (metricsChannelRef.current) {
        supabase.removeChannel(metricsChannelRef.current);
      }
    };
  }, [refreshPlatformMetricsForAdIds, trackedAdIds, userId]);

  useEffect(() => {
    if (geoChannelRef.current) {
      supabase.removeChannel(geoChannelRef.current);
      geoChannelRef.current = null;
    }
    if (!userId) {
      return () => undefined;
    }
    const filter = buildInFilter('ad_id', trackedAdIds);
    if (!filter) {
      return () => undefined;
    }
    const adTitleMap = new Map<string, string>(adsList.map((ad) => [ad.id, ad.title]));
    const channel = supabase
      .channel(`realtime-geo-metrics-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ad_platform_geo_metrics_current', filter },
        () => {
          void refreshGeoDistributionForAdIds(trackedAdIds, adTitleMap);
        },
      )
      .subscribe();
    geoChannelRef.current = channel;
    return () => {
      if (geoChannelRef.current) {
        supabase.removeChannel(geoChannelRef.current);
      }
    };
  }, [adsList, refreshGeoDistributionForAdIds, trackedAdIds, userId]);

  // Prepare a list of platforms with metrics for rendering
  const platformEntries = Object.entries(SUPPORTED_PLATFORM_KEYS).map(([key, label]) => {
    const m = platformMetrics[key] || {
      impressions: 0,
      clicks: 0,
      spend: 0,
      revenue: 0,
      conversions: 0,
      reach: 0,
      ctr: 0,
      cpc: 0,
    };
    return { key, label, metrics: m };
  });

  const totalImpressions = platformEntries.reduce((sum, entry) => sum + entry.metrics.impressions, 0);
  const totalClicks = platformEntries.reduce((sum, entry) => sum + entry.metrics.clicks, 0);
  const totalSpend = platformEntries.reduce((sum, entry) => sum + entry.metrics.spend, 0);
  const averageCtr = totalImpressions ? (totalClicks / totalImpressions) * 100 : 0;
  const averageCpc = totalClicks ? totalSpend / totalClicks : 0;
  const hasData = totalImpressions > 0 || totalClicks > 0;

  const bestPlatform = platformEntries.reduce<{
    key: string;
    label: string;
    metrics: PlatformMetricSummary;
  } | null>((best, entry) => {
    if (!best) return entry;
    return entry.metrics.clicks > best.metrics.clicks ? entry : best;
  }, null);

  // Prepare data for charts. If there is no data, the arrays will be empty and
  // the charts will show an empty state.
  const barData = platformEntries.map(({ label, metrics }) => ({
    name: label,
    impressions: metrics.impressions,
    clicks: metrics.clicks,
  }));
  const pieData = platformEntries.map(({ label, metrics }) => ({
    name: label,
    value: metrics.impressions,
  }));
  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
  const selectedAdOption = geoAdFilter === 'all' ? null : adOptions.find((ad) => ad.id === geoAdFilter);
  const geoTableRows = useMemo(() => geoDisplayDistribution, [geoDisplayDistribution]);
  const hasGeoData = geoTableRows.length > 0;
  const geoEmptyMessage =
    !hasGeoData && geoAdFilter !== 'all' && selectedAdOption && !selectedAdOption.hasData
      ? 'This ad has not produced location targeting data yet.'
      : geoPlatformFilter === 'all'
        ? 'Publish a campaign with location targeting to populate this table.'
        : 'No location targeting data for the selected platform yet.';

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle className="text-xl">Real-Time Platform Analytics</CardTitle>
          <p className="text-sm text-muted-foreground">
            Detailed infographics highlighting which channels are driving performance right now
          </p>
        </div>
        <div className="flex flex-col gap-1 text-sm text-muted-foreground lg:items-end">
          <span>Total platforms tracked: {platformEntries.length}</span>
          {lastUpdated && (
            <span className="text-xs">Last update · {new Date(lastUpdated).toLocaleString()}</span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-8">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatChip
            icon={<Eye className="h-4 w-4 text-blue-500" />}
            label="Total Impressions"
            value={totalImpressions}
            accent="from-blue-500/10 to-transparent"
          />
          <StatChip
            icon={<MousePointer className="h-4 w-4 text-emerald-500" />}
            label="Total Clicks"
            value={totalClicks}
            accent="from-emerald-500/10 to-transparent"
          />
          <StatChip
            icon={<TrendingUp className="h-4 w-4 text-purple-500" />}
            label="Average CTR"
            value={Number.isFinite(averageCtr) ? `${averageCtr.toFixed(2)}%` : '0%'}
            accent="from-purple-500/10 to-transparent"
          />
          <StatChip
            icon={<CreditCard className="h-4 w-4 text-orange-500" />}
            label="Avg. CPC"
            value={Number.isFinite(averageCpc) && averageCpc > 0 ? `$${averageCpc.toFixed(2)}` : '$0.00'}
            accent="from-orange-500/10 to-transparent"
          />
        </div>

        {bestPlatform && hasData && (
          <div className="rounded-xl border border-border/70 bg-card p-4 md:p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm uppercase tracking-wide text-muted-foreground">Top Performing Channel</p>
                <h3 className="text-2xl font-semibold">{bestPlatform.label}</h3>
                <p className="text-sm text-muted-foreground">
                  {bestPlatform.metrics.clicks.toLocaleString()} clicks ·{' '}
                  {calculateClickRate(bestPlatform.metrics.impressions, bestPlatform.metrics.clicks).toFixed(2)}% CTR
                </p>
              </div>
              <div className="flex gap-6 text-sm">
                <div>
                  <p className="text-muted-foreground">Impressions<InfoTip term="impressions" /></p>
                  <p className="text-lg font-semibold">
                    {bestPlatform.metrics.impressions.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Spend<InfoTip term="spend" /></p>
                  <p className="text-lg font-semibold">
                    {bestPlatform.metrics.spend ? `$${bestPlatform.metrics.spend.toFixed(2)}` : '$0.00'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Charts Section */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Impressions Distribution Pie Chart */}
          <div className="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h4 className="text-base font-semibold">Impressions Distribution</h4>
                <p className="text-xs text-muted-foreground">Relative share per platform</p>
              </div>
              <Badge variant="secondary" className="text-xs">
                {hasData ? 'Live' : 'No data'}
              </Badge>
            </div>
            <div className="h-64">
              {hasData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyMetricState />
              )}
            </div>
          </div>
          {/* Impressions vs Clicks Bar Chart */}
          <div className="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h4 className="text-base font-semibold">Impressions vs Clicks</h4>
                <p className="text-xs text-muted-foreground">Volume comparison per network</p>
              </div>
              <Badge variant="outline" className="text-xs">
                {totalClicks.toLocaleString()} clicks
              </Badge>
            </div>
            <div className="h-64">
              {hasData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="impressions" fill="#3b82f6" name="Impressions" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="clicks" fill="#10b981" name="Clicks" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyMetricState />
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h4 className="text-base font-semibold">Location Distribution</h4>
              <p className="text-xs text-muted-foreground">
                Structured location performance table by ad and platform.
              </p>
            </div>
            <div className="grid gap-3 text-xs text-muted-foreground sm:grid-cols-3">
              <div className="space-y-1">
                <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Ad
                </span>
                <Select value={geoAdFilter} onValueChange={(value) => setGeoAdFilter(value)}>
                  <SelectTrigger className="h-9 w-full sm:w-[260px]">
                    <SelectValue placeholder="All ads" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72 sm:w-[260px]">
                    <SelectItem
                      value="all"
                      className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                    >
                      All ads
                    </SelectItem>
                    {adOptions.map((ad) => (
                      <SelectItem
                        key={ad.id}
                        value={ad.id}
                        className="py-2 data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                      >
                        <span className="block max-w-[220px] truncate font-medium" title={ad.title}>
                          {ad.title}
                        </span>
                        {!ad.hasData && (
                          <span className="block text-[10px] text-muted-foreground">
                            No location data yet
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Level
                </span>
                <Select value={geoGranularity} onValueChange={(value) => setGeoGranularity(value as GeoGranularity)}>
                  <SelectTrigger className="h-9 w-full sm:w-[180px]">
                    <SelectValue placeholder="Location" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      value="city"
                      className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                    >
                      Location (City)
                    </SelectItem>
                    <SelectItem
                      value="region"
                      className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                    >
                      Region
                    </SelectItem>
                    <SelectItem
                      value="country"
                      className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                    >
                      Country
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Platform
                </span>
                <Select value={geoPlatformFilter} onValueChange={(value) => setGeoPlatformFilter(value)}>
                  <SelectTrigger className="h-9 w-full sm:w-[180px]">
                    <SelectValue placeholder="All platforms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      value="all"
                      className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                    >
                      All platforms
                    </SelectItem>
                    {availableGeoPlatforms.map((platform) => (
                      <SelectItem
                        key={platform}
                        value={platform}
                        className="data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
                      >
                        {platform}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {hasGeoData ? (
            <div className="rounded-lg border border-border/70">
              <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Location performance</p>
                <p>{geoTableRows.length} rows</p>
              </div>
              <div className="max-h-[440px] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead>Location</TableHead>
                      <TableHead className="hidden md:table-cell">Ad</TableHead>
                      <TableHead className="hidden lg:table-cell">Platforms</TableHead>
                      <TableHead className="text-right">Impressions</TableHead>
                      <TableHead className="text-right">Clicks</TableHead>
                      <TableHead className="text-right">CTR</TableHead>
                      <TableHead className="text-right">Spend</TableHead>
                      <TableHead className="hidden xl:table-cell text-right">Reach</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {geoTableRows.map((entry) => (
                      <TableRow key={`${entry.adId}-${entry.location}`}>
                        <TableCell className="align-top">
                          <p className="font-medium text-foreground">
                            {formatLocationLabel(entry.location, geoGranularity)}
                          </p>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                          {entry.adTitle}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                          {entry.platforms.join(', ') || 'Unspecified'}
                        </TableCell>
                        <TableCell className="text-right">{entry.impressions.toLocaleString()}</TableCell>
                        <TableCell className="text-right">{entry.clicks.toLocaleString()}</TableCell>
                        <TableCell className="text-right">{entry.ctr.toFixed(2)}%</TableCell>
                        <TableCell className="text-right">
                          {entry.spend > 0 ? `$${entry.spend.toFixed(2)}` : '$0.00'}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell text-right">
                          {entry.reach.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : (
            <EmptyMetricState message="No location data" description={geoEmptyMessage} />
          )}
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">Platform Sync Health</p>
            <p className="text-xs text-muted-foreground">Stale after 15 minutes</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {platformEntries.map((entry) => {
              const health = platformFreshness[entry.key];
              const hasData = Boolean(health?.lastFetchedAt);
              return (
                <Badge
                  key={`sync-${entry.key}`}
                  className={
                    hasData
                      ? health?.isStale
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-700'
                  }
                >
                  {entry.label}:{' '}
                  {hasData
                    ? health?.isStale
                      ? 'Stale'
                      : 'Fresh'
                    : 'No sync yet'}
                </Badge>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const StatChip: React.FC<StatChipProps> = ({ icon, label, value, accent }) => (
  <div className={`rounded-xl border border-border/70 bg-card p-4 ${accent ? `bg-gradient-to-br ${accent}` : ''}`}>
    <div className="flex items-center gap-3">
      <div className="rounded-md border border-border/70 bg-muted/30 p-2">{icon}</div>
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{typeof value === 'number' ? value.toLocaleString() : value}</p>
      </div>
    </div>
  </div>
);

const EmptyMetricState = ({
  message = 'No live data yet',
  description = 'Publish an ad or wait for the next analytics sync.',
}: EmptyMetricStateProps) => (
  <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
    <p>{message}</p>
    <p className="text-xs">{description}</p>
  </div>
);

const Dashboard = () => {
  const { user, userProfile } = useAuth();
  const userId = user?.id ?? null;
  const { subscriptionStatus } = useSubscriptionStatus();
  const { formatCurrency } = useCurrencyConverter();
  const { wallet, loading: walletLoading } = useAdCredits();
  const {
    summary: aiCredits,
    loading: aiCreditsLoading,
    error: aiCreditsError,
  } = useAICredits();
  const [ads, setAds] = useState<Ad[]>([]);
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive,
  });
  const [stats, setStats] = useState({
    totalViews: 0,
    totalClicks: 0,
    activeAds: 0,
    clickRate: 0,
    unreadMessages: 0,
  });
  const [loading, setLoading] = useState(true);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isRetrying = useRef(false);
  const fetchInFlightRef = useRef(false);

  const displayCurrency = 'USD';
  const formatCreditValue = (value: number) => {
    if (!Number.isFinite(value)) return '0';
    if (Number.isInteger(value)) return value.toString();
    return value.toFixed(1).replace(/\.0$/, '');
  };
  const bundleCost = AI_CREDIT_COSTS.text + AI_CREDIT_COSTS.image + AI_CREDIT_COSTS.video;

  const fetchDashboardData = useCallback(
    async (retryCount = 0) => {
      if (retryCount === 0 && fetchInFlightRef.current) {
        return;
      }
      fetchInFlightRef.current = true;
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      isRetrying.current = false;
      try {
        // Ensure session is valid before fetching data
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session) {
          logger.debug('Session invalid, attempting refresh');
          const { error: refreshError } = await supabase.auth.refreshSession();
          if (refreshError && retryCount < 2) {
            isRetrying.current = true;
            retryTimeoutRef.current = setTimeout(() => {
              isRetrying.current = false;
              fetchDashboardData(retryCount + 1);
            }, 1000);
            return;
          }
        }

        // Fetch subscription, ads, and messages in parallel
        const [
          { data: adsData, error: adsError },
          { data: messagesData, error: messagesError },
        ] = await Promise.all([
          supabase
            .from('ads')
            .select('*')
            .eq('user_id', userId || '')
            .order('created_at', { ascending: false }),
          supabase
            .from('messages')
            .select('id')
            .eq('recipient_id', userId || '')
            .eq('is_read', false),
        ]);

        if (adsError) {
          logger.warn('Ads fetch error', adsError);
          if (adsError.message?.includes('refresh_token') && retryCount < 2) {
            isRetrying.current = true;
            retryTimeoutRef.current = setTimeout(() => {
              isRetrying.current = false;
              fetchDashboardData(retryCount + 1);
            }, 1000);
            return;
          }
        } else {
          setAds(adsData || []);
        }

        if (messagesError) {
          logger.warn('Messages fetch error', messagesError);
        }

        // Calculate stats with fallback data
        const safeAdsData = adsData || [];
        const totalViews = safeAdsData.reduce((sum, ad) => sum + (ad.views_count || 0), 0);
        const totalClicks = safeAdsData.reduce((sum, ad) => sum + (ad.clicks_count || 0), 0);
        const activeAds = safeAdsData.filter((ad) => ad.status === 'approved').length;
        const clickRate = calculateClickRate(totalViews, totalClicks);
        const unreadMessages = messagesData?.length || 0;

        setStats({
          totalViews,
          totalClicks,
          activeAds,
          clickRate,
          unreadMessages,
        });
      } catch (error: unknown) {
        logger.error('Error fetching dashboard data', error);

        if (error instanceof Error && error.message?.includes('refresh_token') && retryCount < 2) {
          isRetrying.current = true;
          retryTimeoutRef.current = setTimeout(() => {
            isRetrying.current = false;
            fetchDashboardData(retryCount + 1);
          }, 2000);
        } else {
          toast.error('Unable to load dashboard data. Please refresh the page.');
        }
      } finally {
        fetchInFlightRef.current = false;
        if (!isRetrying.current) setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    if (userId === null) {
      // No authenticated user, stop loading so we can show a message
      setLoading(false);
      return;
    }

    if (userId) {
      fetchDashboardData();

      // Set up real-time subscriptions for key metrics
      const adsChannel = supabase
        .channel('ads-changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'ads',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            logger.debug('Ads updated, refreshing data');
            fetchDashboardData();
          },
        )
        .subscribe();

      const messagesChannel = supabase
        .channel('messages-changes')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `recipient_id=eq.${userId}`,
          },
          () => {
            logger.debug('New message received, refreshing data');
            fetchDashboardData();
          },
        )
        .subscribe();

      // Auto-refresh every 5 minutes
      const refreshInterval = setInterval(
        () => {
          fetchDashboardData();
        },
        5 * 60 * 1000,
      );

      return () => {
        supabase.removeChannel(adsChannel);
        supabase.removeChannel(messagesChannel);
        clearInterval(refreshInterval);
        if (retryTimeoutRef.current) {
          clearTimeout(retryTimeoutRef.current);
        }
      };
    }
  }, [userId, fetchDashboardData]);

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

  const pieData = [
    { name: 'Active', value: stats.activeAds, color: '#10b981' },
    {
      name: 'Pending',
      value: ads.filter((ad) => ad.status === 'pending_approval').length,
      color: '#f59e0b',
    },
    {
      name: 'Paused',
      value: ads.filter((ad) => ad.status === 'paused').length,
      color: '#3b82f6',
    },
    {
      name: 'Draft',
      value: ads.filter((ad) => ad.status === 'draft').length,
      color: '#6b7280',
    },
  ];

  if (loading) {
    return (
      <DashboardLayout title="Dashboard">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  if (!user) {
    return (
      <DashboardLayout title="Dashboard">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center space-y-4">
            <p className="text-muted-foreground">You must be logged in to view the dashboard.</p>
            <Button asChild>
              <Link to="/auth/login">Go to Login</Link>
            </Button>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={`Welcome back, ${userProfile?.first_name || 'User'}!`}
      subtitle="Here's an overview of your advertising performance"
      actions={
        <Button asChild>
          <Link to="/ads/create">
            <Plus className="w-4 h-4 mr-2" />
            Create Ad
          </Link>
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Smart Notifications */}
        <SmartNotifications userId={user?.id || ''} context="dashboard" />

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
          <div className="space-y-8 xl:col-span-3">
            <section className="space-y-4">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Ads Page Performance</h2>
                  <p className="text-sm text-muted-foreground">
                    Live clicks and views exactly as visitors see them on your public ads page.
                  </p>
                </div>
                <Badge variant="outline" className="w-fit text-xs uppercase tracking-wide">
                  Synced
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4 sm:gap-4">
                <StatCard
                  title="Total Views"
                  value={stats.totalViews.toLocaleString()}
                  icon={<Eye className="w-5 h-5" />}
                  trend="up"
                />
                <StatCard
                  title="Total Clicks"
                  value={stats.totalClicks.toLocaleString()}
                  icon={<MousePointer className="w-5 h-5" />}
                  trend="up"
                />
                <StatCard
                  title="Active Ads"
                  value={stats.activeAds.toString()}
                  icon={<Target className="w-5 h-5" />}
                  trend="neutral"
                />
                <StatCard
                  title="Click Rate"
                  value={`${stats.clickRate.toFixed(1)}%`}
                  icon={<TrendingUp className="w-5 h-5" />}
                  trend="up"
                />
              </div>
            </section>
          </div>
          <div className="space-y-6 xl:col-span-2">
           
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Wallet2 className="w-5 h-5 text-primary" />
                  Wallet Balance
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {publishingBillingMode === 'platform_wallet'
                    ? 'Funds for enterprise publishing reserves and wallet add-ons'
                    : 'Funds for wallet-based add-ons'}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <div className="text-3xl font-bold">
                    {wallet
                      ? formatCurrency(wallet.balance, wallet.currency || displayCurrency || 'USD')
                      : walletLoading
                        ? 'Loading…'
                        : formatCurrency(0, displayCurrency || 'USD')}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {publishingBillingMode === 'platform_wallet'
                      ? 'Enterprise publishing reserves estimated spend from this wallet.'
                      : 'Publishing spend uses connected account billing.'}
                  </p>
                </div>
                <Button asChild variant="outline" className="w-full">
                  <Link to="/balance">Manage Balance</Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                  <Sparkles className="w-5 h-5 text-primary" />
                  AI Credits
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Shared pool for text, image, and video generations.
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {aiCreditsLoading ? (
                  <p className="text-sm text-muted-foreground">Checking balance…</p>
                ) : aiCredits ? (
                  <>
                    <div>
                      <div className="text-3xl font-bold">
                        {formatCreditValue(aiCredits.remainingCredits)}{' '}
                        <span className="text-base font-medium text-muted-foreground">
                          / {formatCreditValue(aiCredits.totalCredits)} credits
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {aiCredits.planName ? `${aiCredits.planName} plan` : 'Current plan'}
                      </p>
                    </div>
                    <Progress
                      value={
                        aiCredits.totalCredits > 0
                          ? Math.min((aiCredits.remainingCredits / aiCredits.totalCredits) * 100, 100)
                          : 0
                      }
                      className="h-2"
                    />
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {(['text', 'image', 'video'] as const).map((type) => (
                        <div key={type} className="rounded-lg border p-2">
                          <p className="text-muted-foreground capitalize">{type}</p>
                          <p className="font-semibold">
                            {formatCreditValue(aiCredits.usageByType[type])} used
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Full run (copy + image + video) uses {formatCreditValue(bundleCost)} credits ·{' '}
                      {bundleCost > 0
                        ? Math.max(Math.floor(aiCredits.remainingCredits / bundleCost), 0)
                        : 0}{' '}
                      full runs remaining.
                    </p>
                    <Button asChild variant="outline" className="w-full">
                      <Link to="/credits">View Credits</Link>
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      No AI credits yet. Upgrade to unlock Anabel’s copy, image, and video generation.
                    </p>
                    <Button asChild className="w-full">
                      <Link to="/pricing">See Plans</Link>
                    </Button>
                  </>
                )}
                {aiCreditsError && (
                  <p className="text-xs text-destructive">{aiCreditsError}</p>
                )}
              </CardContent>
            </Card>

            {/* Messages Card */}
            <Link to="/messages" className="block">
              <StatCard
                title="Messages"
                value={stats.unreadMessages}
                icon={<Mail className="w-5 h-5" />}
                subtitle="Unread inquiries"
                trend={stats.unreadMessages > 0 ? 'up' : 'neutral'}
                className={`cursor-pointer hover:bg-muted/50 transition-colors ${stats.unreadMessages > 0 ? 'ring-2 ring-primary/20' : ''}`}
              />
            </Link>
          </div>
        </div>

        <section className="space-y-4">
          {user && <RealTimeMetrics userId={user.id} />}
        </section>

        

        {/* Original Charts for comparison */}
        <div className="grid grid-cols-1 gap-6">
          <div className="xl:col-span-2">
            {/* Performance Charts */}
            <div className="space-y-6">
             

              {pieData.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Ad Status Distribution</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={200}>
                      <PieChart>
                        <Pie
                          data={pieData}
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          fill="#8884d8"
                          dataKey="value"
                        >
                          {pieData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>

        {/* Recent Ads */}
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Recent Ads</CardTitle>
              <Button variant="outline" size="sm" asChild>
                <Link to="/ads/manage">View All</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {ads.length > 0 ? (
              <div className="space-y-4">
                {ads.slice(0, 3).map((ad) => (
                  <div
                    key={ad.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between space-y-3 sm:space-y-0 p-3 sm:p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center space-x-3 sm:space-x-4 min-w-0 flex-1">
                      {ad.image_url && (
                        <Image unoptimized width={1200} height={800}
                          src={ad.image_url}
                          alt={ad.title}
                          className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover flex-shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="font-medium text-sm sm:text-base truncate">{ad.title}</h4>
                        <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1">
                          {ad.description.substring(0, 40)}...
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center space-y-1 sm:space-y-0 sm:space-x-4 flex-shrink-0">
                      <div className="text-right">
                        <p className="text-xs sm:text-sm font-medium">{ad.views_count} views</p>
                        <p className="text-xs text-muted-foreground">{ad.clicks_count} clicks</p>
                      </div>
                      <Badge className={`${getStatusColor(ad.status)} text-xs`}>
                        {ad.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Target className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No ads yet</h3>
                <p className="text-muted-foreground mb-4">
                  Create your first ad to start reaching your audience
                </p>
                <Button asChild>
                  <Link to="/ads/create">Create Your First Ad</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;




