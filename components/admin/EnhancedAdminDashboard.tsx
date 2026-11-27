// @ts-nocheck
import { InfoTip } from '@/components/ui/info-tip';
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from '@/lib/navigation';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { AdminAnalyticsCards } from '@/components/admin/AdminAnalyticsCards';
import OptimizedAdminRealTimeMetrics from '@/components/admin/OptimizedAdminRealTimeMetrics';
import { Suspense, lazy } from 'react';
import LoadingState from '@/components/ui/loading-state';

// Lazy load heavy components for better performance
const OptimizedRealTimeMetrics = lazy(
  () => import('@/components/dashboard/OptimizedRealTimeMetrics'),
);
import { StatCard } from '@/components/dashboard/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Target,
  Shield,
  CheckCircle,
  Clock,
  Eye,
  Activity,
  FileText,
  Star,
  ArrowRight,
} from 'lucide-react';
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
  Area,
  AreaChart,
} from 'recharts';

interface RecentUser {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  avatar_url: string | null;
  role: string | null;
  created_at: string;
}

interface RecentAd {
  id: string;
  title: string;
  status: string;
  created_at: string;
}

interface RecentPayment {
  id: string;
  amount: number;
  currency: string;
  payment_gateway: string;
  status: string;
  created_at: string;
}

interface AdminStats {
  totalUsers: number;
  totalAds: number;
  pendingAds: number;
  totalRevenue: number;
  activeSubscriptions: number;
  monthlyGrowth: number;
  conversionRate: number;
  averageAdViews: number;
  recentUsers: RecentUser[];
  recentAds: RecentAd[];
  recentPayments: RecentPayment[];
  systemHealth: {
    cpu: number;
    memory: number;
    storage: number;
    activeUsers: number;
  };
  blogStats: {
    totalPosts: number;
    publishedPosts: number;
    totalViews: number;
    avgViewsPerPost: number;
  };
}

const EnhancedAdminDashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalAds: 0,
    pendingAds: 0,
    totalRevenue: 0,
    activeSubscriptions: 0,
    monthlyGrowth: 0,
    conversionRate: 0,
    averageAdViews: 0,
    recentUsers: [] as RecentUser[],
    recentAds: [] as RecentAd[],
    recentPayments: [] as RecentPayment[],
    systemHealth: {
      cpu: 0,
      memory: 0,
      storage: 0,
      activeUsers: 0,
    },
    blogStats: {
      totalPosts: 0,
      publishedPosts: 0,
      totalViews: 0,
      avgViewsPerPost: 0,
    },
  });
  const [chartData, setChartData] = useState([]);
  const [revenueData, setRevenueData] = useState([]);
  const [userGrowthData, setUserGrowthData] = useState([]);
  const [error, setError] = useState<string | null>(null);

  const convertToUSD = useCallback(
    (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt),
    [],
  );

  const loadDashboardData = useCallback(async () => {
    setError(null);
    try {
      // Load comprehensive dashboard data
      const [usersResult, adsResult, paymentsResult, subscriptionsResult, blogResult] =
        await Promise.all([
          supabase
            .from('profiles')
            .select('id, first_name, last_name, email, avatar_url, role, created_at')
            .order('created_at', { ascending: false })
            .limit(10),
          supabase
            .from('ads')
            .select('id, title, status, created_at', { count: 'exact' })
            .order('created_at', { ascending: false })
            .limit(50),
          supabase
            .from('payments')
            .select('id, amount, currency, payment_gateway, status, created_at')
            .order('created_at', { ascending: false })
            .limit(10),
          supabase
            .from('user_subscriptions')
            .select('id', { count: 'exact' })
            .eq('status', 'active')
            .limit(50),
          supabase.from('blog_posts').select('id, is_published, views_count'),
        ]);

      const errors = [
        usersResult.error,
        adsResult.error,
        paymentsResult.error,
        subscriptionsResult.error,
        blogResult.error,
      ].filter(Boolean);

      if (errors.length) {
        errors.forEach((err) => console.error('Error loading dashboard data:', err));
        setError(errors[0]?.message || 'Unknown error');
        return;
      }

      // Calculate comprehensive stats
      const totalUsers = usersResult.data?.length || 0;
      const totalAds = adsResult.count || 0;
      const pendingAds =
        adsResult.data?.filter((ad) => ad.status === 'pending_approval').length || 0;
      const totalRevenue =
        paymentsResult.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;
      const activeSubscriptions = subscriptionsResult.count || 0;

      // Blog stats
      const totalPosts = blogResult.data?.length || 0;
      const publishedPosts = blogResult.data?.filter((post) => post.is_published).length || 0;
      const totalViews =
        blogResult.data?.reduce((sum, post) => sum + (post.views_count || 0), 0) || 0;

      // Mock additional data for charts
      const mockChartData = [
        { name: 'Jan', users: 65, ads: 28, revenue: 4000 },
        { name: 'Feb', users: 59, ads: 48, revenue: 3000 },
        { name: 'Mar', users: 80, ads: 40, revenue: 2000 },
        { name: 'Apr', users: 81, ads: 56, revenue: 2780 },
        { name: 'May', users: 56, ads: 32, revenue: 1890 },
        { name: 'Jun', users: 55, ads: 42, revenue: 2390 },
        { name: 'Jul', users: 40, ads: 18, revenue: 3490 },
      ];

      // Mock system health data
      const mockSystemHealth = {
        cpu: Math.floor(Math.random() * 30) + 20,
        memory: Math.floor(Math.random() * 40) + 30,
        storage: Math.floor(Math.random() * 20) + 15,
        activeUsers: Math.floor(Math.random() * 50) + 100,
      };

      setStats({
        totalUsers,
        totalAds,
        pendingAds,
        totalRevenue,
        activeSubscriptions,
        monthlyGrowth: 12.5,
        conversionRate: 3.2,
        averageAdViews: Math.floor(totalViews / Math.max(totalAds, 1)),
        recentUsers: (usersResult.data as RecentUser[]) || [],
        recentAds: (adsResult.data?.slice(0, 5) as RecentAd[]) || [],
        recentPayments: (paymentsResult.data as RecentPayment[]) || [],
        systemHealth: mockSystemHealth,
        blogStats: {
          totalPosts,
          publishedPosts,
          totalViews,
          avgViewsPerPost: Math.floor(totalViews / Math.max(publishedPosts, 1)),
        },
      });

      setChartData(mockChartData);
      setRevenueData(mockChartData);
      setUserGrowthData(mockChartData);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
      setError(error instanceof Error ? error.message : String(error));
    }
  }, [convertToUSD]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);

  const getHealthColor = (value: number) => {
    if (value < 30) return 'text-success';
    if (value < 70) return 'text-warning';
    return 'text-destructive';
  };

  if (error) {
    return (
      <div className="space-y-6">
        <p className="text-destructive">Error loading dashboard data: {error}</p>
        <Button variant="outline" onClick={loadDashboardData}>
          <Activity className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Admin Dashboard</h1>
          <p className="text-muted-foreground">
            Welcome back, {user?.email}. Here's your system overview.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={loadDashboardData}>
            <Activity className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Link to="/admin/settings">
            <Button>
              <Shield className="h-4 w-4 mr-2" />
              Settings
            </Button>
          </Link>
        </div>
      </div>

      {/* Enhanced Real-Time Admin Metrics */}
      <OptimizedAdminRealTimeMetrics />

      {/* Enhanced Analytics Cards */}
      <AdminAnalyticsCards
        stats={{
          totalUsers: stats.totalUsers,
          totalAds: stats.totalAds,
          totalRevenue: stats.totalRevenue,
          pendingAds: stats.pendingAds,
          activeSubscriptions: stats.activeSubscriptions,
          monthlyGrowth: stats.monthlyGrowth,
          conversionRate: stats.conversionRate,
          averageAdViews: stats.averageAdViews,
        }}
        chartData={chartData}
      />

      {/* System Health */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            System Health
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-sm">CPU Usage</span>
                <span className={`text-sm ${getHealthColor(stats.systemHealth.cpu)}`}>
                  {stats.systemHealth.cpu}%
                </span>
              </div>
              <Progress value={stats.systemHealth.cpu} className="h-2" />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-sm">Memory</span>
                <span className={`text-sm ${getHealthColor(stats.systemHealth.memory)}`}>
                  {stats.systemHealth.memory}%
                </span>
              </div>
              <Progress value={stats.systemHealth.memory} className="h-2" />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-sm">Storage</span>
                <span className={`text-sm ${getHealthColor(stats.systemHealth.storage)}`}>
                  {stats.systemHealth.storage}%
                </span>
              </div>
              <Progress value={stats.systemHealth.storage} className="h-2" />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-sm">Active Users</span>
                <span className="text-sm text-success">{stats.systemHealth.activeUsers}</span>
              </div>
              <div className="text-xs text-muted-foreground">Last 24 hours</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Analytics Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="realtime">Real-time</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Revenue Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Revenue Overview</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={revenueData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary))"
                      fillOpacity={0.1}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* User Growth */}
            <Card>
              <CardHeader>
                <CardTitle>User Growth</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={userGrowthData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="users"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Recent Users</CardTitle>
                <Link to="/admin/users">
                  <Button variant="ghost" size="sm">
                    View All <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {stats.recentUsers.slice(0, 5).map((user) => (
                    <div key={user.id} className="flex items-center space-x-4">
                      <Avatar>
                        <AvatarImage src={user.avatar_url} />
                        <AvatarFallback>
                          {user.first_name?.[0] || user.email[0].toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 space-y-1">
                        <p className="text-sm font-medium">
                          {user.first_name && user.last_name
                            ? `${user.first_name} ${user.last_name}`
                            : user.email}
                        </p>
                        <p className="text-xs text-muted-foreground">{user.email}</p>
                      </div>
                      <Badge variant={user.role === 'admin' ? 'default' : 'secondary'}>
                        {user.role}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Pending Ads</CardTitle>
                <Link to="/admin/ads">
                  <Button variant="ghost" size="sm">
                    Review All <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {stats.recentAds
                    .filter((ad) => ad.status === 'pending_approval')
                    .slice(0, 5)
                    .map((ad) => (
                      <div key={ad.id} className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium">{ad.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(ad.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <Badge variant="outline">
                          <Clock className="h-3 w-3 mr-1" />
                          Pending
                        </Badge>
                      </div>
                    ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="realtime" className="space-y-4">
          <Suspense fallback={<LoadingState type="metrics" />}>
            <OptimizedRealTimeMetrics />
          </Suspense>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Ad Performance</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="ads" fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Conversion Metrics<InfoTip term="adminConversionMetrics" /></CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center">
                  <span>Ad Approval Rate</span>
                  <span className="font-semibold">
                    {(
                      ((stats.totalAds - stats.pendingAds) / Math.max(stats.totalAds, 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>User Conversion Rate</span>
                  <span className="font-semibold">{stats.conversionRate}%</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Average Ad Views</span>
                  <span className="font-semibold">{stats.averageAdViews}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Monthly Growth</span>
                  <span className="font-semibold text-success">+{stats.monthlyGrowth}%</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="content" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <StatCard
              title="Total Blog Posts"
              value={stats.blogStats.totalPosts}
              icon={<FileText />}
            />
            <StatCard
              title="Published Posts"
              value={stats.blogStats.publishedPosts}
              icon={<CheckCircle />}
            />
            <StatCard title="Total Views" value={stats.blogStats.totalViews} icon={<Eye />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Content Management</CardTitle>
                <Link to="/admin/blog">
                  <Button variant="ghost" size="sm">
                    Manage <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <Link to="/admin/blog">
                  <Button variant="outline" className="w-full justify-start">
                    <FileText className="h-4 w-4 mr-2" />
                    Blog Management
                  </Button>
                </Link>
                <Link to="/admin/categories">
                  <Button variant="outline" className="w-full justify-start">
                    <Target className="h-4 w-4 mr-2" />
                    Category Management
                  </Button>
                </Link>
                <Link to="/admin/content">
                  <Button variant="outline" className="w-full justify-start">
                    <Star className="h-4 w-4 mr-2" />
                    Content Settings
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Content Analytics</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex justify-between">
                    <span>Avg. Views per Post</span>
                    <span className="font-semibold">{stats.blogStats.avgViewsPerPost}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Published Rate</span>
                    <span className="font-semibold">
                      {(
                        (stats.blogStats.publishedPosts / Math.max(stats.blogStats.totalPosts, 1)) *
                        100
                      ).toFixed(1)}
                      %
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Engagement</span>
                    <span className="font-semibold">{stats.blogStats.totalViews}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Recent Payments</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {stats.recentPayments.slice(0, 10).map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">
                        {formatCurrency(convertToUSD(payment.amount, payment.currency))} -{' '}
                        {payment.payment_gateway}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(payment.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge variant={payment.status === 'completed' ? 'default' : 'outline'}>
                      {payment.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default EnhancedAdminDashboard;

