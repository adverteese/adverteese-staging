'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { StatCard } from '@/components/dashboard/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Users, Target, DollarSign, TrendingUp, Calendar } from 'lucide-react';
import { calculateClickRate } from '@/utils/metrics';
import AudienceInsights from '@/components/analytics/AudienceInsights';
import AdverteeseAdsReport from '@/components/analytics/AdverteeseAdsReport';
import type { AppAdminAdminOnlyAnalyticsPageUserGrowthRecord as UserGrowthRecord, AppAdminAdminOnlyAnalyticsPageAdRecord as AdRecord, AppAdminAdminOnlyAnalyticsPagePaymentRecord as PaymentRecord, AppAdminAdminOnlyAnalyticsPageCategoryRecord as CategoryRecord, AppAdminAdminOnlyAnalyticsPageTimeSeriesPoint as TimeSeriesPoint, AppAdminAdminOnlyAnalyticsPageRevenuePoint as RevenuePoint, AppAdminAdminOnlyAnalyticsPageCategoryPoint as CategoryPoint, AppAdminAdminOnlyAnalyticsPageAdPerformancePoint as AdPerformancePoint, AppAdminAdminOnlyAnalyticsPageAnalyticsData as AnalyticsData } from '@/types/pages/admin-only';


const convertToUSD = (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt);

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8'];

const AdminAnalytics = () => {
  const [data, setData] = useState<AnalyticsData>({
    userGrowth: [],
    adPerformance: [],
    revenueData: [],
    categoryDistribution: [],
    userEngagement: [],
    monthlyStats: {
      totalUsers: 0,
      totalAds: 0,
      totalRevenue: 0,
      growthRate: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState('30');

  const fetchAnalyticsData = useCallback(async () => {
    try {
      setLoading(true);

      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(endDate.getDate() - parseInt(timeRange));

      // User growth data
      const { data: userGrowthData } = await supabase
        .from('profiles')
        .select('created_at')
        .gte('created_at', startDate.toISOString())
        .order('created_at')
        .returns<UserGrowthRecord[]>();

      // Ad performance data
      const { data: adData } = await supabase
        .from('ads')
        .select('created_at, status, views_count, clicks_count, title')
        .gte('created_at', startDate.toISOString())
        .returns<AdRecord[]>();

      // Revenue data
      const { data: revenueData } = await supabase
        .from('payments')
        .select('created_at, amount, status, currency')
        .eq('status', 'completed')
        .gte('created_at', startDate.toISOString())
        .returns<PaymentRecord[]>();

      // Category distribution
      const { data: categoryData } = await supabase
        .from('ads')
        .select(
          `
          category_id,
          ad_categories(name)
        `,
        )
        .not('category_id', 'is', null)
        .returns<CategoryRecord[]>();

      // Process data for charts
      const processedUserGrowth = processTimeSeriesData(userGrowthData || [], 'created_at');
      const processedRevenue = processRevenueData(revenueData || []);
      const processedCategories = processCategoryData(categoryData || []);
      const processedAdPerformance = processAdPerformanceData(adData || []);

      // Calculate monthly stats
      const monthlyStats = {
        totalUsers: userGrowthData?.length || 0,
        totalAds: adData?.length || 0,
        totalRevenue:
          revenueData?.reduce(
            (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
            0,
          ) || 0,
        growthRate: calculateGrowthRate(userGrowthData || []),
      };

      setData({
        userGrowth: processedUserGrowth,
        adPerformance: processedAdPerformance,
        revenueData: processedRevenue,
        categoryDistribution: processedCategories,
        userEngagement: [], // Mock data for engagement
        monthlyStats,
      });
    } catch (error) {
      console.error('Error fetching analytics data:', error);
    } finally {
      setLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  const processTimeSeriesData = <T,>(data: T[], dateField: keyof T): TimeSeriesPoint[] => {
    const groupedData: Record<string, number> = {};

    data.forEach((item) => {
      const date = new Date(String(item[dateField] as unknown)).toLocaleDateString();
      groupedData[date] = (groupedData[date] || 0) + 1;
    });

    return Object.entries(groupedData).map(([date, count]) => ({
      date,
      count,
    }));
  };

  const processRevenueData = (data: PaymentRecord[]): RevenuePoint[] => {
    const groupedData: Record<string, number> = {};

    data.forEach((payment) => {
      const date = new Date(payment.created_at).toLocaleDateString();
      groupedData[date] = (groupedData[date] || 0) + convertToUSD(payment.amount, payment.currency);
    });

    return Object.entries(groupedData).map(([date, amount]) => ({
      date,
      amount,
    }));
  };

  const processCategoryData = (data: CategoryRecord[]): CategoryPoint[] => {
    const categoryCount: Record<string, number> = {};

    data.forEach((ad) => {
      const categoryName = ad.ad_categories?.name || 'Uncategorized';
      categoryCount[categoryName] = (categoryCount[categoryName] || 0) + 1;
    });

    return Object.entries(categoryCount).map(([name, value]) => ({
      name,
      value,
    }));
  };

  const processAdPerformanceData = (data: AdRecord[]): AdPerformancePoint[] => {
    return data
      .map((ad) => ({
        title: ad.title ? `${ad.title.substring(0, 20)}...` : 'Untitled',
        views: ad.views_count || 0,
        clicks: ad.clicks_count || 0,
        ctr: calculateClickRate(ad.views_count || 0, ad.clicks_count || 0).toFixed(2),
      }))
      .slice(0, 10);
  };

  const calculateGrowthRate = (userData: UserGrowthRecord[]) => {
    if (userData.length < 2) return 0;

    const now = new Date();
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const currentWeekUsers = userData.filter(
      (user) => new Date(user.created_at) >= lastWeek,
    ).length;

    const previousWeekUsers = userData.filter((user) => {
      const userDate = new Date(user.created_at);
      return (
        userDate >= new Date(lastWeek.getTime() - 7 * 24 * 60 * 60 * 1000) && userDate < lastWeek
      );
    }).length;

    if (previousWeekUsers === 0) return currentWeekUsers > 0 ? 100 : 0;

    return ((currentWeekUsers - previousWeekUsers) / previousWeekUsers) * 100;
  };

  if (loading) {
    return (
      <DashboardLayout title="Admin Analytics">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Admin Analytics"
      subtitle="Comprehensive platform analytics and insights"
    >
      <div className="space-y-6">
        {/* Time Range Selector */}
        <div className="flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <Calendar className="w-4 h-4" />
            <span className="text-sm font-medium">Time Range:</span>
          </div>
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="365">Last year</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Key Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard
            title="Total Users"
            value={data.monthlyStats.totalUsers.toLocaleString()}
            change={{
              value: data.monthlyStats.growthRate,
              isPositive: data.monthlyStats.growthRate >= 0,
            }}
            icon={<Users className="w-5 h-5" />}
            subtitle={`${timeRange} days period`}
          />

          <StatCard
            title="Total Ads"
            value={data.monthlyStats.totalAds.toLocaleString()}
            icon={<Target className="w-5 h-5" />}
            subtitle={`${timeRange} days period`}
          />

          <StatCard
            title="Revenue"
            value={`$${data.monthlyStats.totalRevenue.toLocaleString()}`}
            icon={<DollarSign className="w-5 h-5" />}
            subtitle={`${timeRange} days period`}
          />

          <StatCard
            title="Growth Rate"
            value={`${data.monthlyStats.growthRate.toFixed(1)}%`}
            change={{
              value: data.monthlyStats.growthRate,
              isPositive: data.monthlyStats.growthRate >= 0,
            }}
            icon={<TrendingUp className="w-5 h-5" />}
            subtitle="Week over week"
          />
        </div>

        {/* Analytics Tabs */}
        <Tabs defaultValue="users" className="space-y-6">
          <TabsList className="grid w-full sm:grid-cols-4 gap-1">
            <TabsTrigger value="users">User Analytics</TabsTrigger>
            <TabsTrigger value="ads">Ad Performance</TabsTrigger>
            <TabsTrigger value="revenue">Revenue</TabsTrigger>
            <TabsTrigger value="categories">Categories</TabsTrigger>
          </TabsList>

          <TabsContent value="users" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>User Growth Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <LineChart data={data.userGrowth}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#8884d8" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="ads" className="space-y-6">
            <AudienceInsights scope="all" title="Audience across all ads" />
            <AdverteeseAdsReport scope="all" title="Top performers on Adverteese" />
            <Card>
              <CardHeader>
                <CardTitle>Ad Performance Metrics</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={data.adPerformance}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="title" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="views" fill="#8884d8" name="Views" />
                    <Bar dataKey="clicks" fill="#82ca9d" name="Clicks" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="revenue" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Revenue Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <LineChart data={data.revenueData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip formatter={(value) => [`$${value}`, 'Revenue']} />
                    <Line type="monotone" dataKey="amount" stroke="#82ca9d" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categories" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Ad Category Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <PieChart>
                    <Pie
                      data={data.categoryDistribution}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                      outerRadius={120}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {data.categoryDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default AdminAnalytics;
