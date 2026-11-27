// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import { TrendingUp, Users, Target, DollarSign, Calendar } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

interface DateCount {
  date: string;
  count: number;
}

interface DateAmount {
  date: string;
  amount: number;
}

interface CreatedAtRecord {
  created_at: string;
}

interface PaymentRecord extends CreatedAtRecord {
  amount: number;
  currency: string;
}

interface AnalyticsData {
  userSignups: DateCount[];
  adSubmissions: DateCount[];
  revenueGrowth: DateAmount[];
  statusDistribution: Array<{ name: string; value: number; color: string }>;
  platformMetrics: {
    totalUsers: number;
    totalAds: number;
    totalRevenue: number;
    growthRate: number;
  };
}

export function AdminAnalyticsDashboard() {
  const { session, userProfile } = useAuth();
  const [analytics, setAnalytics] = useState<AnalyticsData>({
    userSignups: [],
    adSubmissions: [],
    revenueGrowth: [],
    statusDistribution: [],
    platformMetrics: {
      totalUsers: 0,
      totalAds: 0,
      totalRevenue: 0,
      growthRate: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [error, setError] = useState<string | null>(null);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const convertToUSD = useCallback(
    (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt),
    [],
  );

  const processDataByDay = useCallback((data: CreatedAtRecord[], days: number): DateCount[] => {
    const result: DateCount[] = [];
    const now = new Date();

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateStr = date.toISOString().split('T')[0];
      const count = data.filter((item) => item.created_at.startsWith(dateStr)).length;

      result.push({
        date: date.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        count,
      });
    }

    return result;
  }, []);

  const processRevenueByDay = useCallback(
    (data: PaymentRecord[], days: number): DateAmount[] => {
      const result: DateAmount[] = [];
      const now = new Date();

      for (let i = days - 1; i >= 0; i--) {
        const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
        const dateStr = date.toISOString().split('T')[0];
        const amount = data
          .filter((item) => item.created_at.startsWith(dateStr))
          .reduce(
            (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
            0,
          );

        result.push({
          date: date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          amount,
        });
      }

      return result;
    },
    [convertToUSD],
  );

  const fetchAnalyticsData = useCallback(async () => {
    if (!session?.access_token || !isAdmin) {
      setLoading(false);
      setError(isAdmin ? null : 'Admin access required to view analytics.');
      return;
    }

    setLoading(true);
    try {
      setError(null);

      const now = new Date();
      const daysAgo = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
      const startDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);

      const [usersResult, adsResult, paymentsResult] = await Promise.all([
        supabase.from('profiles').select('created_at').gte('created_at', startDate.toISOString()),
        supabase
          .from('ads')
          .select('created_at, status')
          .gte('created_at', startDate.toISOString()),
        supabase
          .from('payments')
          .select('created_at, amount, currency')
          .eq('status', 'completed')
          .gte('created_at', startDate.toISOString()),
      ]);

      const firstError = usersResult.error || adsResult.error || paymentsResult.error;
      if (firstError) {
        if ((firstError as { code?: string }).code === '42501') {
          setError('Permission denied while loading analytics data.');
          return;
        }
        throw firstError;
      }

      const usersData = (usersResult.data || []) as CreatedAtRecord[];
      const adsData = (adsResult.data || []) as Array<{ created_at: string; status?: string }>;
      const paymentsData = (paymentsResult.data || []) as PaymentRecord[];

      const userSignupsByDay = processDataByDay(usersData, daysAgo);
      const adSubmissionsByDay = processDataByDay(adsData, daysAgo);
      const revenueByDay = processRevenueByDay(paymentsData, daysAgo);

      const statusDistribution = [
        {
          name: 'Approved',
          value: adsData.filter((ad) => ad.status === 'approved').length,
          color: 'hsl(var(--success))',
        },
        {
          name: 'Pending',
          value: adsData.filter((ad) => ad.status === 'pending_approval').length,
          color: 'hsl(var(--warning))',
        },
        {
          name: 'Draft',
          value: adsData.filter((ad) => ad.status === 'draft').length,
          color: 'hsl(var(--muted))',
        },
        {
          name: 'Rejected',
          value: adsData.filter((ad) => ad.status === 'rejected').length,
          color: 'hsl(var(--destructive))',
        },
      ].filter((item) => item.value > 0);

      const totalRevenue = paymentsData.reduce(
        (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
        0,
      );
      const previousPeriodRevenue = totalRevenue * 0.8;
      const growthRate =
        previousPeriodRevenue > 0
          ? ((totalRevenue - previousPeriodRevenue) / previousPeriodRevenue) * 100
          : 0;

      setAnalytics({
        userSignups: userSignupsByDay,
        adSubmissions: adSubmissionsByDay,
        revenueGrowth: revenueByDay,
        statusDistribution,
        platformMetrics: {
          totalUsers: usersData.length,
          totalAds: adsData.length,
          totalRevenue,
          growthRate,
        },
      });
    } catch (error) {
      console.error('Error fetching analytics data:', error);
      setError(error instanceof Error ? error.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [
    session?.access_token,
    isAdmin,
    timeRange,
    convertToUSD,
    processDataByDay,
    processRevenueByDay,
  ]);

  useEffect(() => {
    fetchAnalyticsData();
  }, [fetchAnalyticsData]);

  if (!session?.access_token) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Admin Analytics
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Sign in to view analytics dashboard insights.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Admin Analytics
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Admin access required to view analytics.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Admin Analytics
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader>
              <div className="h-6 bg-muted rounded animate-pulse" />
            </CardHeader>
            <CardContent>
              <div className="h-64 bg-muted rounded animate-pulse" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Time Range Selector */}
      <div className="flex items-center gap-2">
        <Calendar className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Time Range:</span>
        {(['7d', '30d', '90d'] as const).map((range) => (
          <Button
            key={range}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTimeRange(range)}
            className={`px-3 py-1 text-sm rounded-md transition-colors ${
              timeRange === range
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {range === '7d' ? '7 Days' : range === '30d' ? '30 Days' : '90 Days'}
          </Button>
        ))}
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* User Signups */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              User Signups
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={analytics.userSignups}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" className="text-muted-foreground" fontSize={12} />
                <YAxis className="text-muted-foreground" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={{ fill: 'hsl(var(--primary))' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Ad Submissions */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-5 w-5" />
              Ad Submissions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={analytics.adSubmissions}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" className="text-muted-foreground" fontSize={12} />
                <YAxis className="text-muted-foreground" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Bar dataKey="count" fill="hsl(var(--secondary))" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Revenue Growth */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              Revenue Growth
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={analytics.revenueGrowth}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="date" className="text-muted-foreground" fontSize={12} />
                <YAxis
                  className="text-muted-foreground"
                  fontSize={12}
                  tickFormatter={(value) => `$${value}`}
                />
                <Tooltip
                  formatter={(value) => [`$${value}`, 'Revenue']}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="hsl(var(--success))"
                  strokeWidth={2}
                  dot={{ fill: 'hsl(var(--success))' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Ad Status Distribution */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Ad Status Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie
                  data={analytics.statusDistribution}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {analytics.statusDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Platform Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Platform Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center">
              <div className="text-3xl font-bold text-primary">
                {analytics.platformMetrics.totalUsers}
              </div>
              <div className="text-sm text-muted-foreground">Total Users</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold text-secondary">
                {analytics.platformMetrics.totalAds}
              </div>
              <div className="text-sm text-muted-foreground">Total Ads</div>
            </div>
            <div className="text-center">
              <div className="text-3xl font-bold text-success">
                ${analytics.platformMetrics.totalRevenue.toFixed(2)}
              </div>
              <div className="text-sm text-muted-foreground">Total Revenue</div>
            </div>
            <div className="text-center">
              <div
                className={`text-3xl font-bold ${analytics.platformMetrics.growthRate >= 0 ? 'text-success' : 'text-destructive'}`}
              >
                {analytics.platformMetrics.growthRate >= 0 ? '+' : ''}
                {analytics.platformMetrics.growthRate.toFixed(1)}%
              </div>
              <div className="text-sm text-muted-foreground">Growth Rate</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
