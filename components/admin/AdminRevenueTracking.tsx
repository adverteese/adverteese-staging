import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DollarSign, TrendingUp, TrendingDown, CreditCard } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { useAuth } from '@/hooks/useAuth';

interface PaymentData {
  id: string;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
  payment_gateway: string;
}

interface RevenueMetrics {
  totalRevenue: number;
  monthlyRevenue: number;
  weeklyRevenue: number;
  dailyRevenue: number;
  weeklyGrowth: number;
  monthlyGrowth: number;
  recentPayments: PaymentData[];
  chartData: Array<{ date: string; revenue: number; payments: number }>;
}

export function AdminRevenueTracking() {
  const { session } = useAuth();
  const [revenue, setRevenue] = useState<RevenueMetrics>({
    totalRevenue: 0,
    monthlyRevenue: 0,
    weeklyRevenue: 0,
    dailyRevenue: 0,
    weeklyGrowth: 0,
    monthlyGrowth: 0,
    recentPayments: [],
    chartData: [],
  });
  const [loading, setLoading] = useState(true);

  const convertToUSD = useCallback(
    (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt),
    [],
  );

  const fetchRevenueData = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
      const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
      const twoWeeksAgo = new Date(today.getTime() - 14 * 24 * 60 * 60 * 1000);
      const twoMonthsAgo = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);

      const [
        allPayments,
        recentPayments,
        monthlyPayments,
        weeklyPayments,
        dailyPayments,
        prevWeekPayments,
        prevMonthPayments,
      ] = await Promise.all([
        supabase.from('payments').select('*').eq('status', 'completed'),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .gte('created_at', monthAgo.toISOString()),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .gte('created_at', weekAgo.toISOString()),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .gte('created_at', today.toISOString()),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .gte('created_at', twoWeeksAgo.toISOString())
          .lt('created_at', weekAgo.toISOString()),
        supabase
          .from('payments')
          .select('*')
          .eq('status', 'completed')
          .gte('created_at', twoMonthsAgo.toISOString())
          .lt('created_at', monthAgo.toISOString()),
      ]);

      const totalRevenue =
        allPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;
      const monthlyRevenue =
        monthlyPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;
      const weeklyRevenue =
        weeklyPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;
      const dailyRevenue =
        dailyPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;

      const prevWeekRevenue =
        prevWeekPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;
      const prevMonthRevenue =
        prevMonthPayments.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;

      const weeklyGrowth =
        prevWeekRevenue > 0 ? ((weeklyRevenue - prevWeekRevenue) / prevWeekRevenue) * 100 : 0;
      const monthlyGrowth =
        prevMonthRevenue > 0 ? ((monthlyRevenue - prevMonthRevenue) / prevMonthRevenue) * 100 : 0;

      // Generate chart data for last 7 days
      const chartData = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
        const dateStr = date.toISOString().split('T')[0];
        const dayPayments =
          allPayments.data?.filter((payment) => payment.created_at.startsWith(dateStr)) || [];
        const dayRevenue = dayPayments.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        );

        chartData.push({
          date: date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          revenue: dayRevenue,
          payments: dayPayments.length,
        });
      }

      setRevenue({
        totalRevenue,
        monthlyRevenue,
        weeklyRevenue,
        dailyRevenue,
        weeklyGrowth,
        monthlyGrowth,
        recentPayments: recentPayments.data || [],
        chartData,
      });
    } catch (error) {
      console.error('Error fetching revenue data:', error);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, convertToUSD]);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }

    fetchRevenueData();

    const channel = supabase
      .channel('admin-revenue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, fetchRevenueData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, fetchRevenueData]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const getGrowthIcon = (growth: number) => {
    return growth >= 0 ? TrendingUp : TrendingDown;
  };

  const getGrowthColor = (growth: number) => {
    return growth >= 0 ? 'text-success' : 'text-destructive';
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Revenue Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4 animate-pulse">
              <div className="h-8 bg-muted rounded" />
              <div className="h-32 bg-muted rounded" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Revenue Chart</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-64 bg-muted rounded animate-pulse" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Revenue Overview */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DollarSign className="h-5 w-5" />
            Revenue Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Key Metrics */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-3xl font-bold text-primary">
                  {formatCurrency(revenue.totalRevenue)}
                </div>
                <div className="text-sm text-muted-foreground">Total Revenue</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-secondary">
                  {formatCurrency(revenue.monthlyRevenue)}
                </div>
                <div className="text-sm text-muted-foreground">This Month</div>
              </div>
            </div>

            {/* Growth Indicators */}
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-sm">Weekly Revenue</span>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{formatCurrency(revenue.weeklyRevenue)}</span>
                  <div
                    className={`flex items-center gap-1 ${getGrowthColor(revenue.weeklyGrowth)}`}
                  >
                    {React.createElement(getGrowthIcon(revenue.weeklyGrowth), {
                      className: 'h-4 w-4',
                    })}
                    <span className="text-sm">{Math.abs(revenue.weeklyGrowth).toFixed(1)}%</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-sm">Monthly Growth</span>
                <div className="flex items-center gap-2">
                  <div
                    className={`flex items-center gap-1 ${getGrowthColor(revenue.monthlyGrowth)}`}
                  >
                    {React.createElement(getGrowthIcon(revenue.monthlyGrowth), {
                      className: 'h-4 w-4',
                    })}
                    <span className="text-sm font-medium">
                      {Math.abs(revenue.monthlyGrowth).toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-sm">Today's Revenue</span>
                <span className="font-medium">{formatCurrency(revenue.dailyRevenue)}</span>
              </div>
            </div>

            {/* Recent Payments */}
            <div>
              <h4 className="font-medium mb-3">Recent Payments</h4>
              <div className="space-y-2">
                {revenue.recentPayments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No recent payments</p>
                ) : (
                  revenue.recentPayments.map((payment) => (
                    <div key={payment.id} className="flex justify-between items-center text-sm">
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-muted-foreground" />
                        <span className="capitalize">{payment.payment_gateway}</span>
                      </div>
                      <div className="text-right">
                        <div className="font-medium">
                          {formatCurrency(convertToUSD(payment.amount, payment.currency))}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(payment.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Revenue Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Revenue (Last 7 Days)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={revenue.chartData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="date" className="text-muted-foreground" fontSize={12} />
              <YAxis
                className="text-muted-foreground"
                fontSize={12}
                tickFormatter={formatCurrency}
              />
              <Tooltip
                labelFormatter={(label) => `Date: ${label}`}
                formatter={(value, name) => [
                  name === 'revenue' ? formatCurrency(Number(value)) : value,
                  name === 'revenue' ? 'Revenue' : 'Payments',
                ]}
                contentStyle={{
                  backgroundColor: 'hsl(var(--background))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke="hsl(var(--primary))"
                fill="hsl(var(--primary))"
                fillOpacity={0.1}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
