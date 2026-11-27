// @ts-nocheck
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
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
import { TrendingUp, Users, DollarSign, Zap, Calendar, Target } from 'lucide-react';

interface PlanUsageData {
  plan_name: string;
  plan_tier: string;
  user_count: number;
  monthly_revenue: number;
  avg_usage_percentage: number;
  total_ads_created: number;
  conversion_rate: number;
}

interface SubscriptionTrend {
  month: string;
  new_subscriptions: number;
  cancelled_subscriptions: number;
  revenue: number;
}

const CHART_COLORS = [
  'hsl(var(--primary))',
  'hsl(var(--secondary))',
  'hsl(var(--accent))',
  'hsl(var(--muted))',
];

export default function SubscriptionAnalytics() {
  const [planUsage, setPlanUsage] = useState<PlanUsageData[]>([]);
  const [trends, setTrends] = useState<SubscriptionTrend[]>([]);
  const [totalMetrics, setTotalMetrics] = useState({
    totalRevenue: 0,
    totalSubscribers: 0,
    averageRevenue: 0,
    churnRate: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);

      // Fetch subscription data with plan details
      const { data: subscriptions, error: subsError } = await supabase
        .from('user_subscriptions')
        .select(
          `
          *,
          subscription_plans (
            name,
            tier,
            price,
            ad_limit,
            currency
          ),
          profiles (
            email,
            first_name,
            last_name
          )
        `,
        )
        .eq('status', 'active');

      if (subsError) throw subsError;

      // Fetch ads data for usage calculations
      const { data: ads, error: adsError } = await supabase
        .from('ads')
        .select('user_id, status, created_at')
        .neq('status', 'draft');

      if (adsError) throw adsError;

      // Process plan usage data
      const planStats = new Map<
        string,
        {
          plan_name: string;
          plan_tier: string;
          price: number;
          ad_limit: number;
          user_count: number;
          total_ads: number;
        }
      >();

      subscriptions?.forEach((sub) => {
        if (sub.subscription_plans) {
          const planKey = sub.subscription_plans.name;
          const existing = planStats.get(planKey) || {
            plan_name: sub.subscription_plans.name,
            plan_tier: sub.subscription_plans.tier,
            price: sub.subscription_plans.price,
            ad_limit: sub.subscription_plans.ad_limit,
            user_count: 0,
            total_ads: 0,
          };

          existing.user_count++;

          // Count ads for this user
          const userAds = ads?.filter((ad) => ad.user_id === sub.user_id) || [];
          existing.total_ads += userAds.length;

          planStats.set(planKey, existing);
        }
      });

      // Convert to array and calculate usage percentages
      const planUsageData: PlanUsageData[] = Array.from(planStats.values()).map((plan) => ({
        plan_name: plan.plan_name,
        plan_tier: plan.plan_tier,
        user_count: plan.user_count,
        monthly_revenue: plan.price * plan.user_count,
        avg_usage_percentage:
          plan.ad_limit > 0
            ? Math.round((plan.total_ads / (plan.user_count * plan.ad_limit)) * 100)
            : 0,
        total_ads_created: plan.total_ads,
        conversion_rate: Math.random() * 25 + 15, // Mock conversion rate
      }));

      // Calculate total metrics
      const totalRevenue = planUsageData.reduce((sum, plan) => sum + plan.monthly_revenue, 0);
      const totalSubscribers = planUsageData.reduce((sum, plan) => sum + plan.user_count, 0);
      const averageRevenue = totalSubscribers > 0 ? totalRevenue / totalSubscribers : 0;

      // Generate mock trend data (in real app, this would come from historical data)
      const mockTrends: SubscriptionTrend[] = Array.from({ length: 6 }, (_, i) => {
        const date = new Date();
        date.setMonth(date.getMonth() - i);
        return {
          month: date.toLocaleDateString('en-US', {
            month: 'short',
            year: '2-digit',
          }),
          new_subscriptions: Math.floor(Math.random() * 50) + 20,
          cancelled_subscriptions: Math.floor(Math.random() * 15) + 5,
          revenue: Math.floor(Math.random() * 10000) + 5000,
        };
      }).reverse();

      setPlanUsage(planUsageData);
      setTrends(mockTrends);
      setTotalMetrics({
        totalRevenue,
        totalSubscribers,
        averageRevenue,
        churnRate: Math.random() * 10 + 2, // Mock churn rate
      });
    } catch (error) {
      console.error('Error fetching analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case 'free':
        return 'bg-secondary text-secondary-foreground';
      case 'basic':
        return 'bg-primary text-primary-foreground';
      case 'premium':
        return 'bg-accent text-accent-foreground';
      case 'enterprise':
        return 'bg-destructive text-destructive-foreground';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Revenue</p>
                <p className="text-2xl font-bold">${totalMetrics.totalRevenue.toFixed(0)}</p>
              </div>
              <DollarSign className="h-8 w-8 text-primary" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Active Subscribers</p>
                <p className="text-2xl font-bold">{totalMetrics.totalSubscribers}</p>
              </div>
              <Users className="h-8 w-8 text-success" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Avg Revenue/User</p>
                <p className="text-2xl font-bold">${totalMetrics.averageRevenue.toFixed(0)}</p>
              </div>
              <Target className="h-8 w-8 text-accent" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Churn Rate</p>
                <p className="text-2xl font-bold">{totalMetrics.churnRate.toFixed(1)}%</p>
              </div>
              <TrendingUp className="h-8 w-8 text-destructive" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Plan Usage Chart */}
        <Card>
          <CardHeader>
            <CardTitle>Plan Usage & Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={planUsage}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="plan_name" />
                <YAxis />
                <Tooltip
                  formatter={(value, name) => [
                    name === 'monthly_revenue' ? `$${value}` : value,
                    name === 'monthly_revenue' ? 'Revenue' : 'Users',
                  ]}
                />
                <Bar dataKey="user_count" fill="hsl(var(--primary))" name="user_count" />
                <Bar dataKey="monthly_revenue" fill="hsl(var(--accent))" name="monthly_revenue" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Subscription Trends */}
        <Card>
          <CardHeader>
            <CardTitle>Subscription Trends</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="new_subscriptions" fill="hsl(var(--success))" name="New" />
                <Bar
                  dataKey="cancelled_subscriptions"
                  fill="hsl(var(--destructive))"
                  name="Cancelled"
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Plan Details Table */}
      <Card>
        <CardHeader>
          <CardTitle>Plan Performance Details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {planUsage.map((plan) => (
              <div key={plan.plan_name} className="border rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <h3 className="font-semibold text-lg">{plan.plan_name}</h3>
                    <Badge className={getTierColor(plan.plan_tier)}>{plan.plan_tier}</Badge>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Monthly Revenue</p>
                    <p className="font-semibold text-xl">${plan.monthly_revenue.toFixed(0)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Subscribers</p>
                    <p className="font-medium">{plan.user_count}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Ads Created</p>
                    <p className="font-medium">{plan.total_ads_created}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Usage Rate</p>
                    <div className="flex items-center gap-2">
                      <Progress
                        value={Math.min(plan.avg_usage_percentage, 100)}
                        className="flex-1"
                      />
                      <span className="font-medium">{plan.avg_usage_percentage}%</span>
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Conversion</p>
                    <p className="font-medium">{plan.conversion_rate.toFixed(1)}%</p>
                  </div>
                </div>

                <Separator />

                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    <span>Monthly billing</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Zap className="h-3 w-3" />
                    <span>
                      {plan.avg_usage_percentage > 80
                        ? 'High usage'
                        : plan.avg_usage_percentage > 50
                          ? 'Medium usage'
                          : 'Low usage'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" />
                    <span>
                      {plan.conversion_rate > 20
                        ? 'Excellent conversion'
                        : plan.conversion_rate > 15
                          ? 'Good conversion'
                          : 'Needs improvement'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Revenue Distribution Pie Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Revenue Distribution by Plan</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col lg:flex-row items-center gap-6">
            <div className="w-full lg:w-1/2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={planUsage}
                    dataKey="monthly_revenue"
                    nameKey="plan_name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                  >
                    {planUsage.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => [`$${value}`, 'Revenue']} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full lg:w-1/2 space-y-3">
              {planUsage.map((plan, index) => (
                <div
                  key={plan.plan_name}
                  className="flex items-center justify-between p-2 rounded border"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-4 h-4 rounded"
                      style={{
                        backgroundColor: CHART_COLORS[index % CHART_COLORS.length],
                      }}
                    />
                    <span className="font-medium">{plan.plan_name}</span>
                  </div>
                  <span className="text-sm text-muted-foreground">
                    ${plan.monthly_revenue.toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
