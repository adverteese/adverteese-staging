'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/dashboard/StatCard';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import { useToast } from '@/hooks/use-toast';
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
  LineChart,
  Line,
} from 'recharts';
import { AlertTriangle, BarChart3, CheckCircle2, Download, Eye, Loader2, MousePointer, TrendingUp } from 'lucide-react';
import ShareLinksCard from '@/components/analytics/ShareLinksCard';
import AdvancedInfographics from '@/components/analytics/AdvancedInfographics';
import AudienceInsights from '@/components/analytics/AudienceInsights';
import WhatWorkedCard from '@/components/analytics/WhatWorkedCard';
import TrackingStatusCard from '@/components/analytics/TrackingStatusCard';
import MetaReportingCard from '@/components/analytics/MetaReportingCard';
import LessonsCard from '@/components/analytics/LessonsCard';
import AskAnabelCard from '@/components/analytics/AskAnabelCard';
import AdverteeseAdsReport from '@/components/analytics/AdverteeseAdsReport';
import { calculateClickRate } from '@/utils/metrics';
import type { AppProtectedAnalyticsPageChartDatum as ChartDatum, AppProtectedAnalyticsPageStatusDatum as StatusDatum, AppProtectedAnalyticsPageDailyDatum as DailyDatum, AppProtectedAnalyticsPageAnalyticsData as AnalyticsData, AppProtectedAnalyticsPageExportStatus as ExportStatus } from '@/types/pages/protected-analytics';


const createEmptyAnalytics = (): AnalyticsData => ({
  totalViews: 0,
  totalClicks: 0,
  totalAds: 0,
  clickRate: 0,
  chartData: [],
  statusData: [],
  dailyData: [],
});

const exportStatusConfig: Record<ExportStatus, { title: string; description: string }> = {
  idle: { title: '', description: '' },
  collecting: {
    title: 'Collecting metrics',
    description: 'Compiling impressions, clicks, and performance summaries...',
  },
  rendering: {
    title: 'Rendering charts',
    description: 'Capturing dashboard visualizations for the PDF report.',
  },
  packaging: {
    title: 'Packaging report',
    description: 'Finalizing detailed tables and preparing your download.',
  },
  complete: {
    title: 'Export ready',
    description: 'Your analytics PDF has been downloaded successfully.',
  },
  error: {
    title: 'Export failed',
    description: 'Something went wrong while preparing the report. Please try again.',
  },
};

const Analytics = () => {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<AnalyticsData>(() => createEmptyAnalytics());
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const exportResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userId = user?.id;

  const clearProgressInterval = () => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  };

  const clearExportResetTimeout = () => {
    if (exportResetTimeoutRef.current) {
      clearTimeout(exportResetTimeoutRef.current);
      exportResetTimeoutRef.current = null;
    }
  };

  const startSimulatedProgress = () => {
    clearProgressInterval();
    setExportProgress(0);
    progressIntervalRef.current = setInterval(() => {
      setExportProgress((prev) => {
        if (prev >= 88) return prev;
        const increment = Math.random() * 7 + 3;
        return Math.min(prev + increment, 88);
      });
    }, 400);
  };

  const scheduleExportReset = () => {
    clearExportResetTimeout();
    exportResetTimeoutRef.current = setTimeout(() => {
      setExportStatus('idle');
      setExportProgress(0);
    }, 2600);
  };

  const fetchAnalytics = useCallback(async () => {
    if (!userId) return;

    setLoading(true);

    try {
      const { data: ads, error: adsError } = await supabase
        .from('ads')
        .select('id, title, status')
        .eq('user_id', userId);

      if (adsError) throw adsError;

      if (!ads || ads.length === 0) {
        setAnalytics(createEmptyAnalytics());
        return;
      }

      const adIds = ads.map((ad) => ad.id);
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 6);
      const startDateIso = startDate.toISOString();

      let latestMetrics: Array<{
        ad_id: string;
        platform: string | null;
        impressions: number | null;
        clicks: number | null;
        conversions: number | null;
        reach: number | null;
        spend: number | null;
        fetched_at: string | null;
      }> = [];
      let historicalMetrics: Array<{
        ad_id: string;
        impressions: number | null;
        clicks: number | null;
        fetched_at: string | null;
      }> = [];

      if (adIds.length > 0) {
        const [{ data: latestData, error: latestError }, { data: historyData, error: historyError }] =
          await Promise.all([
            supabase
              .from('ad_platform_metrics_latest')
              .select('ad_id, platform, impressions, clicks, conversions, reach, spend, fetched_at')
              .in('ad_id', adIds),
            supabase
              .from('ad_platform_metrics')
              .select('ad_id, impressions, clicks, fetched_at')
              .in('ad_id', adIds)
              .gte('fetched_at', startDateIso),
          ]);

        if (latestError) throw latestError;
        if (historyError) throw historyError;

        latestMetrics = latestData || [];
        historicalMetrics = historyData || [];
      }

      const dailyTotals: Record<string, { views: number; clicks: number }> = {};
      const timeSeriesSource = historicalMetrics.length > 0 ? historicalMetrics : latestMetrics;
      timeSeriesSource.forEach((entry) => {
        if (!entry.fetched_at) return;
        const date = new Date(entry.fetched_at).toISOString().split('T')[0];
        if (!dailyTotals[date]) {
          dailyTotals[date] = { views: 0, clicks: 0 };
        }
        dailyTotals[date].views += entry.impressions || 0;
        dailyTotals[date].clicks += entry.clicks || 0;
      });

      const dailyData: DailyDatum[] = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        const totals = dailyTotals[dateStr] || { views: 0, clicks: 0 };
        dailyData.push({
          date: date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          views: totals.views,
          clicks: totals.clicks,
        });
      }

      const aggregateByAd = ads.reduce<Record<string, { views: number; clicks: number }>>((acc, ad) => {
        acc[ad.id] = { views: 0, clicks: 0 };
        return acc;
      }, {});

      latestMetrics.forEach((entry) => {
        if (!entry.ad_id || !aggregateByAd[entry.ad_id]) return;
        aggregateByAd[entry.ad_id].views += entry.impressions || 0;
        aggregateByAd[entry.ad_id].clicks += entry.clicks || 0;
      });

      const totalViews = Object.values(aggregateByAd).reduce((sum, item) => sum + item.views, 0);
      const totalClicks = Object.values(aggregateByAd).reduce((sum, item) => sum + item.clicks, 0);
      const clickRate = calculateClickRate(totalViews, totalClicks);

      const chartData: ChartDatum[] = ads.map((ad) => {
        const aggregated = aggregateByAd[ad.id];
        const views = aggregated?.views ?? 0;
        const clicks = aggregated?.clicks ?? 0;
        return {
          name: ad.title.length > 20 ? ad.title.substring(0, 20) + '...' : ad.title,
          views,
          clicks,
          clickRate: calculateClickRate(views, clicks),
        };
      });

      const statusCounts = ads.reduce<Record<string, number>>((acc, ad) => {
        acc[ad.status] = (acc[ad.status] || 0) + 1;
        return acc;
      }, {});

      const statusColorMap: Record<string, string> = {
        approved: '#10b981',
        pending_approval: '#f59e0b',
        paused: '#3b82f6',
        draft: '#6b7280',
        rejected: '#ef4444',
      };

      const statusData: StatusDatum[] = Object.entries(statusCounts).map(([status, count]) => ({
        name: status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        value: count,
        color: statusColorMap[status] ?? '#94a3b8',
      }));

      setAnalytics({
        totalViews,
        totalClicks,
        totalAds: ads.length,
        clickRate,
        chartData,
        statusData,
        dailyData,
      });
    } catch (error) {
      console.error('Error fetching analytics:', error);
      toast({
        title: 'Error',
        description: 'Failed to load analytics data',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [userId, toast]);

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      setAnalytics(createEmptyAnalytics());
      setLoading(false);
      return;
    }
    fetchAnalytics();
  }, [authLoading, userId, fetchAnalytics]);

  useEffect(() => {
    return () => {
      clearProgressInterval();
      clearExportResetTimeout();
    };
  }, []);

  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    setExportStatus('collecting');
    startSimulatedProgress();

    try {
      const doc = new jsPDF();
      setExportProgress((prev) => (prev < 12 ? 12 : prev));

      // --- TITLE ---
      doc.setFontSize(18);
      doc.text('Analytics Report', 14, 20);
      doc.setFontSize(11);
      doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);

      // --- SUMMARY TABLE ---
      doc.setFontSize(14);
      doc.text('Summary', 14, 40);
      autoTable(doc, {
        startY: 45,
        head: [['Metric', 'Value']],
        body: [
          ['Total Views', analytics.totalViews.toLocaleString()],
          ['Total Clicks', analytics.totalClicks.toLocaleString()],
          ['Click Rate', `${analytics.clickRate.toFixed(1)}%`],
          ['Total Ads', analytics.totalAds.toString()],
        ],
      });

      setExportStatus('rendering');
      setExportProgress((prev) => (prev < 45 ? 45 : prev));

      // --- CHARTS AS IMAGES ---
      const chartsToCapture = [
        { id: 'performance-chart', title: 'Performance Trends (7 Days)' },
        { id: 'status-chart', title: 'Ad Status Distribution' },
        { id: 'ad-performance-chart', title: 'Individual Ad Performance' },
      ];

      for (const chart of chartsToCapture) {
        const chartElement = document.getElementById(chart.id);
        if (chartElement) {
          const canvas = await html2canvas(chartElement);
          const imgData = canvas.toDataURL('image/png');
          doc.addPage();
          doc.setFontSize(14);
          doc.text(chart.title, 14, 20);
          doc.addImage(imgData, 'PNG', 10, 30, 180, 100);
        }
      }

      setExportStatus('packaging');
      setExportProgress((prev) => (prev < 80 ? 80 : prev));

      // --- INDIVIDUAL AD PERFORMANCE TABLE ---
      doc.addPage();
      doc.setFontSize(14);
      doc.text('Individual Ad Performance', 14, 20);
      autoTable(doc, {
        startY: 25,
        head: [['Ad Name', 'Views', 'Clicks', 'Click Rate (%)']],
        body: analytics.chartData.map((ad) => [
          ad.name,
          ad.views,
          ad.clicks,
          ad.clickRate.toFixed(2),
        ]),
      });

      // --- AD STATUS TABLE ---
      doc.addPage();
      doc.setFontSize(14);
      doc.text('Ad Status Distribution', 14, 20);
      autoTable(doc, {
        startY: 25,
        head: [['Status', 'Count']],
        body: analytics.statusData.map((status) => [status.name, status.value]),
      });

      // --- DAILY PERFORMANCE TABLE ---
      doc.addPage();
      doc.setFontSize(14);
      doc.text('Daily Performance (Last 7 Days)', 14, 20);
      autoTable(doc, {
        startY: 25,
        head: [['Date', 'Views', 'Clicks']],
        body: analytics.dailyData.map((day) => [day.date, day.views, day.clicks]),
      });

      // --- SAVE PDF ---
      doc.save('analytics_report.pdf');

      setExportStatus('complete');
      setExportProgress(100);

      toast({
        title: 'Export Successful',
        description: 'Your analytics report PDF has been downloaded',
      });
    } catch (error) {
      console.error('Error exporting analytics report:', error);
      setExportStatus('error');
      setExportProgress((prev) => (prev > 15 ? prev : 15));
      toast({
        title: 'Export failed',
        description: 'Unable to export analytics report. Please retry.',
        variant: 'destructive',
      });
    } finally {
      clearProgressInterval();
      setExporting(false);
      scheduleExportReset();
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Analytics Dashboard">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Analytics Dashboard"
      subtitle="Track your ad performance and engagement metrics"
      actions={
        <Button onClick={exportData} variant="outline" disabled={exporting}>
          {exporting ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Exporting
            </>
          ) : (
            <>
              <Download className="w-4 h-4 mr-2" />
              Export Report
            </>
          )}
        </Button>
      }
    >
      <div className="space-y-6">
        {exportStatus !== 'idle' && (
          <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4 transition-all">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div
                  className={`rounded-full p-2 ${
                    exportStatus === 'error'
                      ? 'bg-destructive/10 text-destructive'
                      : exportStatus === 'complete'
                        ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : 'bg-primary/10 text-primary'
                  }`}
                >
                  {exportStatus === 'error' ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : exportStatus === 'complete' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold">{exportStatusConfig[exportStatus].title}</p>
                  <p className="text-xs text-muted-foreground">
                    {exportStatusConfig[exportStatus].description}
                  </p>
                </div>
              </div>
              <span className="text-sm font-semibold sm:text-base">{Math.round(exportProgress)}%</span>
            </div>
            <Progress value={exportProgress} className="h-2" />
          </div>
        )}

        {/* Key Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard
            title="Total Views"
            value={analytics.totalViews.toLocaleString()}
            icon={<Eye className="w-5 h-5" />}
            trend="up"
          />
          <StatCard
            title="Total Clicks"
            value={analytics.totalClicks.toLocaleString()}
            icon={<MousePointer className="w-5 h-5" />}
            trend="up"
          />
          <StatCard
            title="Click Rate"
            value={`${analytics.clickRate.toFixed(1)}%`}
            icon={<TrendingUp className="w-5 h-5" />}
            trend="up"
          />
          <StatCard
            title="Total Ads"
            value={analytics.totalAds.toString()}
            icon={<BarChart3 className="w-5 h-5" />}
            trend="neutral"
          />
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" id="performance-chart">
          {/* Performance Trends */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <TrendingUp className="w-5 h-5" />
                <span>Performance Trends (7 Days)</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={analytics.dailyData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="views"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={{ fill: 'hsl(var(--primary))' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="clicks"
                    stroke="hsl(var(--secondary))"
                    strokeWidth={2}
                    dot={{ fill: 'hsl(var(--secondary))' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Ad Status Distribution */}
          <Card id="status-chart">
            <CardHeader>
              <CardTitle>Ad Status Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={analytics.statusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={5}
                    dataKey="value"
                    label={({ name, percent }) =>
                      `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                    }
                  >
                    {analytics.statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        {/* Individual Ad Performance */}
        {analytics.chartData.length > 0 && (
          <Card id="ad-performance-chart">
            <CardHeader>
              <CardTitle>Individual Ad Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={analytics.chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="views" fill="hsl(var(--primary))" name="Views" />
                  <Bar dataKey="clicks" fill="hsl(var(--secondary))" name="Clicks" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        {/* Advanced Analytics Features */}
        <div className="grid grid-cols-1 gap-6">
          {/* Plain-language summary of what worked for each ad */}
          <WhatWorkedCard userId={user?.id} />
          <LessonsCard userId={user?.id} />
          <AskAnabelCard userId={user?.id} />
          <TrackingStatusCard userId={user?.id} />
          <MetaReportingCard userId={user?.id} />

          {/* Advanced Infographics */}
          <AdvancedInfographics userId={user?.id || ''} timeframe="30d" />

          {/* Real age / gender data reported by the ad platforms */}
          <AudienceInsights scope="mine" userId={user?.id} />
          <AdverteeseAdsReport scope="mine" userId={user?.id} />

          {/* Share links that show where visitors come from */}
          <ShareLinksCard userId={user?.id} />
        </div>

        {/* Insights & Recommendations */}
        <Card>
          <CardHeader>
            <CardTitle>Insights & Recommendations</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {analytics.clickRate > 5 && (
                <div className="flex items-start space-x-3 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                  <TrendingUp className="w-5 h-5 text-green-600 mt-0.5" />
                  <div>
                    <h4 className="font-medium text-green-900 dark:text-green-100">
                      Excellent Click Rate!
                    </h4>
                    <p className="text-sm text-green-700 dark:text-green-200">
                      Your {analytics.clickRate.toFixed(1)}% click rate is above industry average.
                      Keep creating engaging content!
                    </p>
                  </div>
                </div>
              )}

              {analytics.totalAds < 5 && (
                <div className="flex items-start space-x-3 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                  <BarChart3 className="w-5 h-5 text-blue-600 mt-0.5" />
                  <div>
                    <h4 className="font-medium text-blue-900 dark:text-blue-100">
                      Create More Ads
                    </h4>
                    <p className="text-sm text-blue-700 dark:text-blue-200">
                      You have {analytics.totalAds} ads. Creating more ads can help increase your
                      reach and engagement.
                    </p>
                  </div>
                </div>
              )}

              {analytics.clickRate < 2 && analytics.totalViews > 100 && (
                <div className="flex items-start space-x-3 p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                  <MousePointer className="w-5 h-5 text-orange-600 mt-0.5" />
                  <div>
                    <h4 className="font-medium text-orange-900 dark:text-orange-100">
                      Improve Click Rate
                    </h4>
                    <p className="text-sm text-orange-700 dark:text-orange-200">
                      Your click rate is {analytics.clickRate.toFixed(1)}%. Try improving your
                      call-to-action or ad content to increase engagement.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Analytics;
