// @ts-nocheck
import { InfoTip } from '@/components/ui/info-tip';
import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BarChart3, Globe, Target, Zap, Trophy, Activity } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Line,
  Area,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ComposedChart,
} from 'recharts';
import { calculateClickRate } from '@/utils/metrics';
import { extractCountriesFromMetadata } from '@/utils/platformMetadata';

/**
 * This component renders a comprehensive set of visual analytics for the user dashboard.
 * It fetches the user’s ads from Supabase and derives a variety of metrics including
 * totals, top‑performing ads, geographic distribution, hourly performance, and a
 * conversion funnel.  In addition, it now derives per‑platform metrics from the
 * underlying ads rather than sourcing data from the ads page directly.  The
 * resulting platformData array feeds a radar chart that specifies each platform
 * alongside its performance (CTR), reach (views) and engagement (clicks).
 */

interface InfographicData {
  totalViews: number;
  totalClicks: number;
  clickRate: number;
  topPerformingAds: Array<{
    title: string;
    views: number;
    clicks: number;
    ctr: number;
  }>;
  geographicData: Array<{
    region: string;
    views: number;
    percentage: number;
  }>;
  timeData: Array<{
    hour: string;
    views: number;
    clicks: number;
  }>;
  deviceData: Array<{
    device: string;
    percentage: number;
    color: string;
  }>;
  platformData: Array<{
    /**
     * Human‑friendly name of the advertising platform.  Examples include
     * “Google Ads”, “Facebook”, “TikTok” and “YouTube”.
     */
    platform: string;
    /**
     * Total number of ads the user currently has associated with this platform.  This
     * allows the infographics table to enumerate how many campaigns are running on
     * each service.
     */
    ads: number;
    /**
     * Click‑through rate (CTR) expressed as a percentage for this platform.  It is
     * computed from the aggregate views and clicks across all ads on the
     * platform.
     */
    performance: number;
    /** Total views accumulated by all ads on this platform within the timeframe. */
    reach: number;
    /** Total clicks accumulated by all ads on this platform within the timeframe. */
    engagement: number;
  }>;
  conversionFunnel: Array<{
    id: string;
    adId: string;
    adTitle: string;
    platform: string;
    impressions: number;
    clicks: number;
    conversions: number;
    ctr: number;
    geoTargets: string[];
    geoBreakdown?: Record<string, { impressions: number; clicks: number }>;
  }>;
}

interface AdvancedInfographicsProps {
  userId?: string;
  timeframe?: '7d' | '30d' | '90d';
}

type AdRecord = {
  id: string;
  title?: string | null;
  created_at: string;
  views_count?: number | null;
  clicks_count?: number | null;
  geo_targets?: string[] | null;
};

const PLATFORM_LABELS: Record<string, string> = {
  google_ads: 'Google Ads',
  facebook_ads: 'Facebook',
  instagram_ads: 'Instagram',
  tiktok_ads: 'TikTok',
  youtube_ads: 'YouTube',
};

const normalizeRecord = (value: unknown): Record<string, unknown> | null => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
};

const extractMetadataFromAdditional = (
  metrics: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null => {
  const raw = normalizeRecord(metrics?.raw);
  if (!raw) return null;
  const targeting = normalizeRecord(raw.targeting);
  const performance = normalizeRecord(raw.performance);
  const regions = raw.region;
  const locations = Array.isArray(raw.locations) ? raw.locations : null;
  const merged: Record<string, unknown> = {};
  if (targeting) {
    merged.targeting = targeting;
  }
  if (performance) {
    merged.performance = performance;
  }
  if (typeof regions === 'string') {
    merged.region = regions;
  }
  if (locations) {
    merged.locations = locations;
  }
  if (Array.isArray(raw.breakdown)) {
    merged.breakdown = raw.breakdown;
  }
  return Object.keys(merged).length > 0 ? merged : null;
};

const mergeMetadataSources = (
  publicationMetadata: Record<string, unknown> | null,
  metricsMetadata: Record<string, unknown> | null,
): Record<string, unknown> | null => {
  const primary = normalizeRecord(publicationMetadata);
  if (primary && metricsMetadata) {
    return { ...metricsMetadata, ...primary };
  }
  return primary ?? metricsMetadata ?? null;
};

const extractGeoBreakdown = (
  metadata: Record<string, unknown> | null,
): Record<string, { impressions: number; clicks: number }> | null => {
  const performance = normalizeRecord(metadata?.performance);
  const breakdown = Array.isArray(performance?.breakdown)
    ? (performance?.breakdown as Record<string, unknown>[])
    : null;
  if (!breakdown) return null;
  const totals: Record<string, { impressions: number; clicks: number }> = {};
  breakdown.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const record = entry as Record<string, unknown>;
    const country =
      typeof record.country === 'string' && record.country.trim().length > 0 ? record.country : null;
    if (!country) return;
    const impressions =
      typeof record.impressions === 'number'
        ? record.impressions
        : typeof record.impressions === 'string'
          ? Number(record.impressions)
          : 0;
    const clicks =
      typeof record.clicks === 'number'
        ? record.clicks
        : typeof record.clicks === 'string'
          ? Number(record.clicks)
          : 0;
    if (!totals[country]) {
      totals[country] = { impressions: 0, clicks: 0 };
    }
    totals[country].impressions += Number.isFinite(impressions) ? impressions : 0;
    totals[country].clicks += Number.isFinite(clicks) ? clicks : 0;
  });
  return Object.keys(totals).length > 0 ? totals : null;
};

const AdvancedInfographics: React.FC<AdvancedInfographicsProps> = ({
  userId,
  timeframe = '30d',
}) => {
  const [data, setData] = useState<InfographicData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState('performance');

  /**
   * Fetches the user’s ads from Supabase and constructs the infographic data.
   * The computation has been extended to derive per‑platform statistics based
   * solely on the ads’ `publishing_platforms` field.  This ensures the
   * infographics table no longer relies on state from the ads page.
   */
  const generateInfographicData = useCallback(async () => {
    setLoading(true);

    try {
      if (userId) {
        // Fetch real user ads data
        const { data: ads, error: adsError } = await supabase
          .from('ads')
          .select('*')
          .eq('user_id', userId);

        if (adsError) throw adsError;

        // Filter ads based on selected timeframe
        const daysMap: Record<'7d' | '30d' | '90d', number> = {
          '7d': 7,
          '30d': 30,
          '90d': 90,
        };
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - (daysMap[timeframe] || 30));
        const typedAds: AdRecord[] = Array.isArray(ads) ? (ads as AdRecord[]) : [];
        const filteredAds = typedAds.filter((ad) => {
          if (!ad.created_at) return false;
          const createdAt = new Date(ad.created_at);
          return Number.isFinite(createdAt.getTime()) && createdAt >= startDate;
        });

        const adMap = new Map<string, AdRecord>(filteredAds.map((ad) => [ad.id, ad]));
        const filteredAdIds = filteredAds.map((ad) => ad.id);

        let conversionEntries: InfographicData['conversionFunnel'] = [];

        if (filteredAdIds.length > 0) {
          const { data: publications, error: publicationError } = await supabase
            .from('ad_platform_publications')
            .select('id, ad_id, platform, metadata')
            .in('ad_id', filteredAdIds);

          if (publicationError) throw publicationError;

          const publicationMap = new Map(
            (publications || []).map((pub) => [
              pub.id,
              {
                adId: pub.ad_id,
                platform: pub.platform,
                metadata: (pub.metadata as Record<string, unknown> | null) ?? null,
              },
            ]),
          );

          const publicationIds = (publications || []).map((pub) => pub.id).filter(Boolean);

          if (publicationIds.length > 0) {
            const { data: metricRows, error: metricError } = await supabase
              .from('ad_platform_metrics_latest')
              .select('publication_id, ad_id, platform, impressions, clicks, conversions, additional_metrics')
              .in('publication_id', publicationIds);

            if (metricError) throw metricError;

            conversionEntries =
              metricRows?.map((row) => {
                const adTitle = adMap.get(row.ad_id)?.title ?? 'Untitled Ad';
                const platformKey = row.platform ?? '';
                const platformLabel = PLATFORM_LABELS[platformKey] ?? platformKey ?? 'Platform';
                const publicationMetadata = publicationMap.get(row.publication_id ?? '')?.metadata ?? null;
                const metricsMetadata = extractMetadataFromAdditional(
                  (row as { additional_metrics?: Record<string, unknown> | null })?.additional_metrics ?? null,
                );
                const mergedMetadata = mergeMetadataSources(publicationMetadata, metricsMetadata);
                const geoTargets = extractCountriesFromMetadata(mergedMetadata);
                const geoBreakdown = extractGeoBreakdown(mergedMetadata);
                const impressions = row.impressions ?? 0;
                const clicks = row.clicks ?? 0;
                return {
                  id: row.publication_id ?? `${row.ad_id}-${platformKey}`,
                  adId: row.ad_id,
                  adTitle,
                  platform: platformLabel,
                  impressions,
                  clicks,
                  conversions: row.conversions ?? 0,
                  ctr: calculateClickRate(impressions, clicks),
                  geoTargets,
                  geoBreakdown,
                };
              }) ?? [];
          }
        }

        if (conversionEntries.length === 0) {
          conversionEntries = filteredAds.map((ad) => ({
            id: ad.id,
            adId: ad.id,
            adTitle: ad.title ?? 'Untitled Ad',
            platform: 'Ads Page',
            impressions: ad.views_count || 0,
            clicks: ad.clicks_count || 0,
            conversions: 0,
            ctr: calculateClickRate(ad.views_count || 0, ad.clicks_count || 0),
            geoTargets: [],
          }));
        }

        const totalViews =
          conversionEntries.reduce((sum, entry) => sum + entry.impressions, 0) ||
          filteredAds.reduce((sum: number, ad) => sum + (ad.views_count || 0), 0);
        const totalClicks =
          conversionEntries.reduce((sum, entry) => sum + entry.clicks, 0) ||
          filteredAds.reduce((sum: number, ad) => sum + (ad.clicks_count || 0), 0);
        const clickRate = calculateClickRate(totalViews, totalClicks);

        const perAdAggregation = new Map<
          string,
          { title: string; views: number; clicks: number }
        >();
        conversionEntries.forEach((entry) => {
          const aggregation = perAdAggregation.get(entry.adId) || {
            title: entry.adTitle,
            views: 0,
            clicks: 0,
          };
          aggregation.views += entry.impressions;
          aggregation.clicks += entry.clicks;
          perAdAggregation.set(entry.adId, aggregation);
        });

        const topPerformingAds = Array.from(perAdAggregation.values())
          .map((ad) => ({
            title: ad.title,
            views: ad.views,
            clicks: ad.clicks,
            ctr: calculateClickRate(ad.views, ad.clicks),
          }))
          .sort((a, b) => b.ctr - a.ctr)
          .slice(0, 4);

        const geoTotals: Record<string, { views: number; clicks: number }> = {};
        conversionEntries.forEach((entry) => {
          if (entry.geoBreakdown && Object.keys(entry.geoBreakdown).length > 0) {
            Object.entries(entry.geoBreakdown).forEach(([country, metrics]) => {
              if (!geoTotals[country]) {
                geoTotals[country] = { views: 0, clicks: 0 };
              }
              geoTotals[country].views += metrics.impressions;
              geoTotals[country].clicks += metrics.clicks;
            });
            return;
          }
          if (entry.geoTargets.length === 0) return;
          const impressionsPerTarget = entry.impressions / entry.geoTargets.length;
          const clicksPerTarget = entry.clicks / entry.geoTargets.length;
          entry.geoTargets.forEach((country) => {
            if (!geoTotals[country]) {
              geoTotals[country] = { views: 0, clicks: 0 };
            }
            geoTotals[country].views += impressionsPerTarget;
            geoTotals[country].clicks += clicksPerTarget;
          });
        });

        if (
          Object.keys(geoTotals).length === 0 &&
          filteredAds.some((ad) => typeof ad.views_count === 'number' && ad.views_count > 0)
        ) {
          filteredAds.forEach((ad) => {
            if (!Array.isArray(ad.geo_targets) || ad.geo_targets.length === 0) return;
            const impressionsPerTarget = (ad.views_count || 0) / ad.geo_targets.length;
            ad.geo_targets.forEach((country: string) => {
              if (!geoTotals[country]) {
                geoTotals[country] = { views: 0, clicks: 0 };
              }
              geoTotals[country].views += impressionsPerTarget;
              geoTotals[country].clicks += (ad.clicks_count || 0) / ad.geo_targets.length;
            });
          });
        }

        const totalGeoViews = Object.values(geoTotals).reduce((sum, value) => sum + value.views, 0);
        const geographicData = Object.entries(geoTotals)
          .map(([region, value]) => ({
            region,
            views: value.views,
            percentage: totalGeoViews > 0 ? (value.views / totalGeoViews) * 100 : 0,
          }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 8);

        // Generate time data based on ad creation times
        const timeData = Array.from({ length: 24 }, (_, hour) => {
          const hourAds = filteredAds.filter((ad) => {
            if (!ad.created_at) return false;
            const createdAt = new Date(ad.created_at);
            if (!Number.isFinite(createdAt.getTime())) {
              return false;
            }
            return createdAt.getHours() === hour;
          });
          return {
            hour: `${hour}:00`,
            views: hourAds.reduce((sum: number, ad) => sum + (ad.views_count || 0), 0),
            clicks: hourAds.reduce((sum: number, ad) => sum + (ad.clicks_count || 0), 0),
          };
        });

        // Device data remains static; proper tracking would be required for real data
        const deviceData = [
          { device: 'Mobile', percentage: 60, color: '#3b82f6' },
          { device: 'Desktop', percentage: 35, color: '#10b981' },
          { device: 'Tablet', percentage: 5, color: '#f59e0b' },
        ];

        const platformSummary = new Map<
          string,
          { label: string; adIds: Set<string>; views: number; clicks: number }
        >();
        conversionEntries.forEach((entry) => {
          const summary =
            platformSummary.get(entry.platform) || {
              label: entry.platform,
              adIds: new Set<string>(),
              views: 0,
              clicks: 0,
            };
          summary.adIds.add(entry.adId);
          summary.views += entry.impressions;
          summary.clicks += entry.clicks;
          platformSummary.set(entry.platform, summary);
        });

        const platformData = Array.from(platformSummary.values()).map((platform) => ({
          platform: platform.label,
          ads: platform.adIds.size,
          performance: calculateClickRate(platform.views, platform.clicks),
          reach: platform.views,
          engagement: platform.clicks,
        }));

        const conversionFunnel = conversionEntries;

        setData({
          totalViews,
          totalClicks,
          clickRate,
          topPerformingAds,
          geographicData,
          timeData,
          deviceData,
          platformData,
          conversionFunnel,
        });
      } else {
        // No user data available
        setData({
          totalViews: 0,
          totalClicks: 0,
          clickRate: 0,
          topPerformingAds: [],
          geographicData: [],
          timeData: Array.from({ length: 24 }, (_, i) => ({
            hour: `${i}:00`,
            views: 0,
            clicks: 0,
          })),
          deviceData: [],
          platformData: [],
          conversionFunnel: [],
        });
      }
    } catch (error) {
      console.error('Error generating infographic data:', error);
      // Set empty data on error
      setData({
        totalViews: 0,
        totalClicks: 0,
        clickRate: 0,
        topPerformingAds: [],
        geographicData: [],
        timeData: Array.from({ length: 24 }, (_, i) => ({
          hour: `${i}:00`,
          views: 0,
          clicks: 0,
        })),
        deviceData: [],
        platformData: [],
        conversionFunnel: [],
      });
    }
    setLoading(false);
  }, [userId, timeframe]);

  useEffect(() => {
    generateInfographicData();
  }, [generateInfographicData]);

  if (loading || !data) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-96">
          <div className="text-center space-y-4">
            <Activity className="w-12 h-12 animate-spin mx-auto text-primary" />
            <p className="text-muted-foreground">Generating infographics...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Build the three infographic tabs
  const performanceInfographic = (
    <div className="space-y-6">
      {/* Header Stats */}
      <div className="bg-gradient-to-r from-primary/10 to-secondary/10 p-6 rounded-lg">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="text-center">
            <div className="text-3xl font-bold text-primary">
              {data.totalViews.toLocaleString()}
            </div>
            <div className="text-sm text-muted-foreground">Total Views</div>
          </div>
          <div className="text-center">
            <div className="text-3xl font-bold text-green-600">
              {data.totalClicks.toLocaleString()}
            </div>
            <div className="text-sm text-muted-foreground">Total Clicks</div>
          </div>
          <div className="text-center">
            <div className="text-3xl font-bold text-blue-600">{data.clickRate.toFixed(2)}%</div>
            <div className="text-sm text-muted-foreground">Click Rate</div>
          </div>
        </div>
      </div>

      {/* Top Performing Ads */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="w-5 h-5" />
            Top Performing Ads
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {data.topPerformingAds.map((ad, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <Badge
                    variant="outline"
                    className="w-8 h-8 rounded-full flex items-center justify-center"
                  >
                    {index + 1}
                  </Badge>
                  <div>
                    <div className="font-medium">{ad.title}</div>
                    <div className="text-sm text-muted-foreground">
                      {ad.views.toLocaleString()} views • {ad.clicks.toLocaleString()} clicks
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-primary">{ad.ctr.toFixed(2)}%</div>
                  <div className="text-xs text-muted-foreground">CTR<InfoTip term="ctr" /></div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

    </div>
  );

  // Timeline infographic showing hourly performance
  const timelineInfographic = (
    <div className="space-y-6">
      {/* Activity Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Performance Timeline
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={data.timeData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="hour" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="views"
                fill="hsl(var(--primary))"
                fillOpacity={0.3}
                stroke="hsl(var(--primary))"
              />
              <Line type="monotone" dataKey="clicks" stroke="hsl(var(--chart-2))" strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );

  // Funnel and platform performance infographic
  const funnelInfographic = (
    <div className="space-y-6">
      {/* Conversion Funnel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="w-5 h-5" />
            Conversion Performance by Platform
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Powered by live metrics from your published platforms
          </p>
        </CardHeader>
        <CardContent>
          {data.conversionFunnel.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.conversionFunnel.map((entry) => (
                <div key={entry.id} className="rounded-xl border bg-card/60 p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase text-muted-foreground">{entry.platform}</p>
                      <p className="text-base font-semibold leading-tight">{entry.adTitle}</p>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {entry.ctr.toFixed(2)}% CTR
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground text-xs">Impressions<InfoTip term="impressions" /></p>
                      <p className="font-semibold">{entry.impressions.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Clicks</p>
                      <p className="font-semibold">{entry.clicks.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Conversions<InfoTip term="conversions" /></p>
                      <p className="font-semibold">{entry.conversions.toLocaleString()}</p>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">Geography</div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {entry.geoTargets.length > 0 ? (
                      entry.geoTargets.slice(0, 4).map((country) => (
                        <span
                          key={`${entry.id}-${country}`}
                          className="rounded-full bg-muted px-2 py-1 text-muted-foreground"
                        >
                          {country}
                        </span>
                      ))
                    ) : (
                      <span className="text-muted-foreground">No targeting data</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center">
              No platform conversion data yet.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Geographic Distribution */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="w-5 h-5" />
            Geographic Performance
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.geographicData.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={data.geographicData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="region" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px',
                  }}
                  formatter={(value: number) => value.toLocaleString()}
                />
                <Bar dataKey="views" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-muted-foreground text-center">
              No geographic data available.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Platform Performance Radar */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="w-5 h-5" />
            Platform Performance Matrix
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <RadarChart data={data.platformData}>
              <PolarGrid />
              <PolarAngleAxis dataKey="platform" className="text-xs" />
              <PolarRadiusAxis
                angle={0}
                domain={[
                  0,
                  Math.max(
                    100,
                    ...data.platformData.map((platform) =>
                      Math.max(platform.reach, platform.engagement, platform.performance),
                    ),
                  ),
                ]}
                className="text-xs"
              />
              <Radar
                name="Performance"
                dataKey="performance"
                stroke="hsl(var(--primary))"
                fill="hsl(var(--primary))"
                fillOpacity={0.3}
                strokeWidth={2}
              />
              <Radar
                name="Reach"
                dataKey="reach"
                stroke="hsl(var(--secondary))"
                fill="hsl(var(--secondary))"
                fillOpacity={0.3}
                strokeWidth={2}
              />
              <Radar
                name="Engagement"
                dataKey="engagement"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.3}
                strokeWidth={2}
              />
              <Tooltip />
            </RadarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Platforms & Ads Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            Platforms & Ads
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.platformData && data.platformData.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left border-b">
                    <th className="py-2 pr-4 font-medium">Platform</th>
                    <th className="py-2 pr-4 font-medium">Ads</th>
                    <th className="py-2 pr-4 font-medium">CTR<InfoTip term="ctr" /></th>
                  </tr>
                </thead>
                <tbody>
                  {data.platformData.map((platform) => (
                    <tr key={platform.platform} className="border-b last:border-b-0">
                      <td className="py-2 pr-4">{platform.platform}</td>
                      <td className="py-2 pr-4">{platform.ads}</td>
                      <td className="py-2 pr-4">{platform.performance.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No platform data available.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5" />
              Advanced Infographics
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Comprehensive visual analytics and insights
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs value={selectedTemplate} onValueChange={setSelectedTemplate}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="performance" className="flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              Performance
            </TabsTrigger>
            <TabsTrigger value="timeline" className="flex items-center gap-2">
              <Activity className="w-4 h-4" />
              Timeline
            </TabsTrigger>
            <TabsTrigger value="funnel" className="flex items-center gap-2">
              <Target className="w-4 h-4" />
              Conversion
            </TabsTrigger>
          </TabsList>
          <TabsContent value="performance" className="mt-6">
            {performanceInfographic}
          </TabsContent>
          <TabsContent value="timeline" className="mt-6">
            {timelineInfographic}
          </TabsContent>
          <TabsContent value="funnel" className="mt-6">
            {funnelInfographic}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
};

export default AdvancedInfographics;
