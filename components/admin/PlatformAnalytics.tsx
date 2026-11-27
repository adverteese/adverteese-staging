// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  loadLatestPlatformMetrics,
  type PlatformMetricSnapshot,
} from '@/utils/platformMetrics';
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
  Facebook,
  Youtube,
  Globe,
  TrendingUp,
  AlertCircle,
  CheckCircle,
  Clock,
  XCircle,
  RefreshCw,
} from 'lucide-react';

interface PlatformStats {
  platform: string;
  totalAds: number;
  publishedAds: number;
  failedAds: number;
  pendingAds: number;
  totalImpressions: number;
  totalClicks: number;
  totalSpend: number;
  totalConversions: number;
  totalReach: number;
  lastUpdated?: string;
}

interface PerformanceMetrics {
  views?: number;
  impressions?: number;
  clicks?: number;
  spend?: number;
  revenue?: number;
  conversions?: number;
  reach?: number;
  ctr?: number;
  cpc?: number;
  fetchedAt?: string;
}

interface Publication {
  id: string;
  platform: string;
  status: 'pending' | 'publishing' | 'published' | 'failed' | 'paused' | 'expired';
  created_at: string;
  published_at?: string;
  error_message?: string;
  metadata?: {
    performance?: PerformanceMetrics;
  };
  ads?: {
    title?: string;
    user_id?: string;
    profiles?: {
      first_name?: string;
      last_name?: string;
      email?: string;
    };
  };
}

const platformIcons = {
  google_ads: Globe,
  facebook_ads: Facebook,
  instagram_ads: Facebook,
  tiktok_ads: () => <div className="w-4 h-4 bg-foreground rounded-sm" />,
  youtube_ads: Youtube,
};

const platformColors = {
  google_ads: '#4285f4',
  facebook_ads: '#1877f2',
  instagram_ads: '#1877f2',
  tiktok_ads: '#000000',
  youtube_ads: '#ff0000',
};

const META_PRIMARY_PLATFORM = 'facebook_ads';
const META_LINKED_PLATFORMS: string[] = [];
const resolveMetaPlatform = (platform: string) =>
  META_LINKED_PLATFORMS.includes(platform) ? META_PRIMARY_PLATFORM : platform;

const PLATFORM_DISPLAY_NAMES: Record<string, string> = {
  google_ads: 'Google Ads',
  facebook_ads: 'Facebook Ads',
  instagram_ads: 'Instagram Ads',
  tiktok_ads: 'TikTok Ads',
  youtube_ads: 'YouTube Ads',
};

const statusIcons = {
  pending: Clock,
  publishing: RefreshCw,
  published: CheckCircle,
  failed: XCircle,
  paused: AlertCircle,
};

const statusColors = {
  pending: 'hsl(var(--warning))',
  publishing: 'hsl(var(--info))',
  published: 'hsl(var(--success))',
  failed: 'hsl(var(--destructive))',
  paused: 'hsl(var(--muted))',
};

const parseNumeric = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.length > 0) {
    const normalized = value.replace(/[^0-9.+-]/g, '');
    if (normalized.length === 0) return undefined;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
};

const resolveNumeric = (...values: Array<unknown>): number => {
  for (const value of values) {
    const parsed = parseNumeric(value);
    if (parsed !== undefined) {
      return parsed;
    }
  }
  return 0;
};

const resolveTimestamp = (...values: Array<unknown>): string | undefined => {
  for (const value of values) {
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return undefined;
};

export const PlatformAnalytics: React.FC = () => {
  const [platformStats, setPlatformStats] = useState<PlatformStats[]>([]);
  const [recentPublications, setRecentPublications] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchPlatformAnalytics = useCallback(async (): Promise<void> => {
    try {
      const { data: publications, error } = await supabase.from('ad_platform_publications').select(`
          platform,
          status,
          metadata,
          created_at,
          ads (
            title,
            user_id,
            profiles:user_id (
              first_name,
              last_name,
              email
            )
          )
        `);

      if (error) {
        console.error('Platform analytics query error:', error);
        throw error;
      }

      if (!publications) {
        setPlatformStats([]);
        return;
      }

      const publicationList = publications as Publication[];
      let metricsByPublication: Map<string, PlatformMetricSnapshot> = new Map();

      try {
        const publicationIds = publicationList.map((pub) => pub.id).filter((id): id is string => Boolean(id));
        if (publicationIds.length > 0) {
          metricsByPublication = await loadLatestPlatformMetrics(supabase, publicationIds);
        }
      } catch (metricsError) {
        console.error('Error fetching platform metrics:', metricsError);
      }

      const stats = publicationList.reduce((acc, pub) => {
        const canonicalPlatform = resolveMetaPlatform(pub.platform);
        if (!acc[canonicalPlatform]) {
          acc[canonicalPlatform] = {
            platform: canonicalPlatform,
            totalAds: 0,
            publishedAds: 0,
            failedAds: 0,
            pendingAds: 0,
            totalImpressions: 0,
            totalClicks: 0,
            totalSpend: 0,
            totalConversions: 0,
            totalReach: 0,
            lastUpdated: undefined,
          };
        }

        const platformStat = acc[canonicalPlatform];
        platformStat.totalAds += 1;

        switch (pub.status) {
          case 'published':
            platformStat.publishedAds += 1;
            break;
          case 'failed':
            platformStat.failedAds += 1;
            break;
          case 'pending':
          case 'publishing':
            platformStat.pendingAds += 1;
            break;
        }

        const metrics = metricsByPublication.get(pub.id);
        const performance = pub.metadata?.performance as PerformanceMetrics | undefined;

        const impressions = resolveNumeric(
          metrics?.impressions,
          performance?.impressions,
          performance?.views,
        );
        const clicks = resolveNumeric(metrics?.clicks, performance?.clicks);
        const spend = resolveNumeric(
          metrics?.spend,
          metrics?.revenue,
          performance?.spend,
          performance?.revenue,
        );
        const conversions = resolveNumeric(metrics?.conversions, performance?.conversions);
        const reach = resolveNumeric(metrics?.reach, performance?.reach);
        const updatedAt = resolveTimestamp(metrics?.fetched_at, performance?.fetchedAt);

        platformStat.totalImpressions += impressions;
        platformStat.totalClicks += clicks;
        platformStat.totalSpend += spend;
        platformStat.totalConversions += conversions;
        platformStat.totalReach += reach;

        if (updatedAt) {
          const existing = platformStat.lastUpdated;
          if (!existing || new Date(updatedAt).getTime() > new Date(existing).getTime()) {
            platformStat.lastUpdated = updatedAt;
          }
        }

        return acc;
      }, {} as Record<string, PlatformStats>);

      setPlatformStats(Object.values(stats));
    } catch (error) {
      console.error('Error fetching platform analytics:', error);
      toast({
        title: 'Error',
        description: 'Failed to fetch platform analytics',
        variant: 'destructive',
      });
    }
  }, [toast]);

  const fetchRecentPublications = useCallback(async (): Promise<void> => {
    try {
      const { data: publications, error } = await supabase
        .from('ad_platform_publications')
        .select(
          `
          id,
          platform,
          status,
          created_at,
          published_at,
          error_message,
          ads (
            title,
            user_id,
            profiles:user_id (
              first_name,
              last_name,
              email
            )
          )
        `,
        )
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        console.error('Recent publications query error:', error);
        throw error;
      }

      setRecentPublications((publications || []) as Publication[]);
    } catch (error) {
      console.error('Error fetching recent publications:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const retryFailedPublication = useCallback(
    async (publicationId: string): Promise<void> => {
      try {
        const { error } = await supabase
          .from('ad_platform_publications')
          .update({ status: 'pending' })
          .eq('id', publicationId);

        if (error) throw error;

        toast({
          title: 'Success',
          description: 'Publication queued for retry',
        });

        fetchRecentPublications();
      } catch (error) {
        console.error('Error retrying publication:', error);
        toast({
          title: 'Error',
          description: 'Failed to retry publication',
          variant: 'destructive',
        });
      }
    },
    [toast, fetchRecentPublications],
  );

  useEffect(() => {
    fetchPlatformAnalytics();
    fetchRecentPublications();
  }, [fetchPlatformAnalytics, fetchRecentPublications]);

  const totalAds = platformStats.reduce((sum, stat) => sum + stat.totalAds, 0);
  const totalPublished = platformStats.reduce((sum, stat) => sum + stat.publishedAds, 0);
  const totalFailed = platformStats.reduce((sum, stat) => sum + stat.failedAds, 0);
  const totalSpend = platformStats.reduce((sum, stat) => sum + stat.totalSpend, 0);

  const formatTimestamp = (value?: string) => {
    if (!value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    return parsed.toLocaleString();
  };

  const chartData = platformStats.map((stat) => ({
    platform: PLATFORM_DISPLAY_NAMES[stat.platform] ?? stat.platform.replace('_', ' ').toUpperCase(),
    published: stat.publishedAds,
    failed: stat.failedAds,
    pending: stat.pendingAds,
  }));

  const pieData = platformStats.map((stat) => ({
    name: PLATFORM_DISPLAY_NAMES[stat.platform] ?? stat.platform.replace('_', ' ').toUpperCase(),
    value: stat.totalAds,
    color: platformColors[stat.platform as keyof typeof platformColors],
  }));

  if (loading) {
    return <div className="space-y-4">Loading platform analytics...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Publications</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalAds}</div>
            <p className="text-xs text-muted-foreground">Across all platforms</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Published</CardTitle>
            <CheckCircle className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">{totalPublished}</div>
            <p className="text-xs text-muted-foreground">
              {totalAds > 0 ? Math.round((totalPublished / totalAds) * 100) : 0}% success rate
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Failed</CardTitle>
            <XCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{totalFailed}</div>
            <p className="text-xs text-muted-foreground">
              {totalAds > 0 ? Math.round((totalFailed / totalAds) * 100) : 0}% failure rate
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ad Spend (7d)</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalSpend.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">Latest platform-reported spend</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts and Details */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="platforms">Platforms</TabsTrigger>
          <TabsTrigger value="recent">Recent Publications</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Publication Status by Platform</CardTitle>
                <CardDescription>Compare publication success across platforms</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="platform" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="published" fill="hsl(var(--success))" />
                    <Bar dataKey="failed" fill="hsl(var(--destructive))" />
                    <Bar dataKey="pending" fill="hsl(var(--warning))" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Platform Distribution</CardTitle>
                <CardDescription>Total ads by platform</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      dataKey="value"
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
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
          </div>
        </TabsContent>

        <TabsContent value="platforms" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {platformStats.map((stat) => {
            const Icon = platformIcons[stat.platform as keyof typeof platformIcons];
            const successRate = stat.totalAds > 0 ? (stat.publishedAds / stat.totalAds) * 100 : 0;
            const lastUpdatedDisplay = formatTimestamp(stat.lastUpdated);

              return (
                <Card key={stat.platform}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Icon className="h-4 w-4" />
                      {PLATFORM_DISPLAY_NAMES[stat.platform] ?? stat.platform.replace('_', ' ').toUpperCase()}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span>Success Rate</span>
                      <span className="font-medium">{successRate.toFixed(1)}%</span>
                    </div>
                    <Progress value={successRate} className="h-2" />

                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="text-muted-foreground">Total: </span>
                        <span className="font-medium">{stat.totalAds}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Published: </span>
                        <span className="font-medium text-success">{stat.publishedAds}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Failed: </span>
                        <span className="font-medium text-destructive">{stat.failedAds}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Pending: </span>
                        <span className="font-medium text-warning">{stat.pendingAds}</span>
                      </div>
                    </div>

                    {(stat.totalImpressions > 0 ||
                      stat.totalClicks > 0 ||
                      stat.totalSpend > 0 ||
                      stat.totalConversions > 0 ||
                      stat.totalReach > 0) && (
                      <div className="pt-2 border-t">
                        <div className="text-xs text-muted-foreground space-y-1">
                          <div>Impressions: {stat.totalImpressions.toLocaleString()}</div>
                          <div>Clicks: {stat.totalClicks.toLocaleString()}</div>
                          {stat.totalReach > 0 && <div>Reach: {stat.totalReach.toLocaleString()}</div>}
                          {stat.totalConversions > 0 && (
                            <div>Conversions: {stat.totalConversions.toLocaleString()}</div>
                          )}
                          {stat.totalSpend > 0 && <div>Spend: ${stat.totalSpend.toLocaleString()}</div>}
                          {lastUpdatedDisplay && <div>Updated: {lastUpdatedDisplay}</div>}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="recent" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Recent Publications</CardTitle>
              <CardDescription>Latest ad publications across all platforms</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentPublications.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    No recent publications found
                  </div>
                ) : (
                  recentPublications.map((pub) => {
                    const Icon = platformIcons[pub.platform as keyof typeof platformIcons] || Globe;
                    const StatusIcon = statusIcons[pub.status] || Clock;

                    return (
                      <div
                        key={pub.id}
                        className="flex items-center justify-between p-4 border rounded-lg"
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="h-5 w-5" />
                          <div>
                            <div className="font-medium">{pub.ads?.title || 'Untitled Ad'}</div>
                            <div className="text-sm text-muted-foreground">
                              by{' '}
                              {pub.ads?.profiles?.first_name && pub.ads?.profiles?.last_name
                                ? `${pub.ads?.profiles.first_name} ${pub.ads?.profiles.last_name}`
                                : pub.ads?.profiles?.email || 'Unknown User'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <Badge variant="outline" className="flex items-center gap-1">
                            <StatusIcon
                              className="h-3 w-3"
                              style={{
                                color: statusColors[pub.status] || 'hsl(var(--muted))',
                              }}
                            />
                            {pub.status}
                          </Badge>

                          {pub.status === 'failed' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => retryFailedPublication(pub.id)}
                            >
                              Retry
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
