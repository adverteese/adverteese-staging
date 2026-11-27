/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type ReactNode = any;

export interface Ad {
  id: string;
  title: string;
  description: string;
  image_url?: string | null;
  video_url?: string | null;
  views_count?: number;
  clicks_count?: number;
  status: string;
}

export interface PlatformMetricSummary {
  impressions: number;
  clicks: number;
  spend: number;
  revenue: number;
  conversions: number;
  reach: number;
  ctr: number;
  cpc: number;
}

export interface PublicationRecord {
  id: string;
  platform?: string | null;
  metadata: Record<string, unknown> | null;
}

export interface GeoPlatformDetail {
  platform: string;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
  locations: string[];
  ctr: number;
}

export type GeoGranularity = 'country' | 'region' | 'city';

export interface GeoDistributionEntry {
  adId: string;
  adTitle: string;
  location: string;
  locationType: GeoGranularity;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
  ctr: number;
  platforms: string[];
  regions: string[];
  locations: string[];
  platformDetails: GeoPlatformDetail[];
  hasLocationWarning: boolean;
}

export type AdditionalMetricsPayload = {
  raw?: Record<string, unknown> | null;
  [key: string]: unknown;
};

export interface PerformanceBreakdownEntry {
  label: string;
  level: GeoGranularity;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
}

export type GeoPlatformBreakdown = {
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
  locations: Set<string>;
};

export interface StatChipProps {
  icon: ReactNode;
  label: string;
  value: number | string;
  accent?: string;
}

export interface EmptyMetricStateProps {
  message?: string;
  description?: string;
}

export interface AdsEngagementTableProps {
  ads: Ad[];
}
