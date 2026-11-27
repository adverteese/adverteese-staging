// @ts-nocheck
import { InfoTip } from '@/components/ui/info-tip';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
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
  Area,
  AreaChart,
} from 'recharts';
import { TrendingUp, Users, MousePointer, DollarSign, Activity, Globe, Zap } from 'lucide-react';

interface ActivityMetrics {
  date: string;
  users: number;
  ads: number;
  subscriptions: number;
  revenue: number;
}

interface PlatformMetrics {
  platform: string;
  users: number;
  ads: number;
  clicks: number;
  revenue: number;
}

interface UserEngagement {
  metric: string;
  value: number;
  change: number;
  period: string;
}

export const UserActivityDashboard: React.FC = () => {
  const [activityData, setActivityData] = useState<ActivityMetrics[]>([]);
  const [platformData, setPlatformData] = useState<PlatformMetrics[]>([]);
  const [engagementMetrics, setEngagementMetrics] = useState<UserEngagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');

  const fetchActivityData = useCallback(async () => {
    try {
      // Generate mock data for the last 30 days
      const days = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
      const mockData: ActivityMetrics[] = [];

      for (let i = days - 1; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);

        mockData.push({
          date: date.toISOString().split('T')[0],
          users: Math.floor(Math.random() * 100) + 50,
          ads: Math.floor(Math.random() * 50) + 20,
          subscriptions: Math.floor(Math.random() * 20) + 5,
          revenue: Math.floor(Math.random() * 1000) + 200,
        });
      }

      setActivityData(mockData);
    } catch (error) {
      console.error('Error fetching activity data:', error);
    }
  }, [timeRange]);

  const fetchPlatformMetrics = useCallback(async () => {
    try {
      const mockPlatformData: PlatformMetrics[] = [
        {
          platform: 'UK',
          users: 1250,
          ads: 3500,
          clicks: 45000,
          revenue: 12500,
        },
        {
          platform: 'Nigeria',
          users: 890,
          ads: 2800,
          clicks: 32000,
          revenue: 8900,
        },
        {
          platform: 'US',
          users: 650,
          ads: 1900,
          clicks: 28000,
          revenue: 15600,
        },
        {
          platform: 'Canada',
          users: 420,
          ads: 1200,
          clicks: 18000,
          revenue: 9200,
        },
      ];

      setPlatformData(mockPlatformData);
    } catch (error) {
      console.error('Error fetching platform metrics:', error);
    }
  }, []);

  const fetchEngagementMetrics = useCallback(async () => {
    try {
      const mockEngagement: UserEngagement[] = [
        {
          metric: 'Daily Active Users',
          value: 2847,
          change: 12.5,
          period: 'vs last month',
        },
        {
          metric: 'Session Duration',
          value: 8.4,
          change: -2.1,
          period: 'minutes avg',
        },
        {
          metric: 'Page Views per Session',
          value: 4.2,
          change: 8.7,
          period: 'pages avg',
        },
        {
          metric: 'Bounce Rate',
          value: 34.2,
          change: -5.3,
          period: 'percentage',
        },
        {
          metric: 'Conversion Rate',
          value: 3.8,
          change: 15.2,
          period: 'percentage',
        },
        {
          metric: 'Customer Lifetime Value',
          value: 247,
          change: 22.4,
          period: 'USD avg',
        },
      ];

      setEngagementMetrics(mockEngagement);
    } catch (error) {
      console.error('Error fetching engagement metrics:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActivityData();
    fetchPlatformMetrics();
    fetchEngagementMetrics();
  }, [fetchActivityData, fetchPlatformMetrics, fetchEngagementMetrics]);

  const totalUsers = platformData.reduce((sum, platform) => sum + platform.users, 0);
  const totalRevenue = platformData.reduce((sum, platform) => sum + platform.revenue, 0);
  const totalAds = platformData.reduce((sum, platform) => sum + platform.ads, 0);
  const totalClicks = platformData.reduce((sum, platform) => sum + platform.clicks, 0);

  const platformColors = ['#8884d8', '#82ca9d', '#ffc658', '#ff7c7c'];

  if (loading) {
    return <div className="space-y-4">Loading user activity dashboard...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Time Range Selector */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">User Activity Dashboard</h2>
          <p className="text-muted-foreground">Monitor user engagement and platform performance</p>
        </div>

        <div className="flex gap-2">
          {(['7d', '30d', '90d'] as const).map((range) => (
            <Button
              key={range}
              variant={timeRange === range ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTimeRange(range)}
            >
              {range === '7d' ? '7 Days' : range === '30d' ? '30 Days' : '90 Days'}
            </Button>
          ))}
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalUsers.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">+12.5% from last month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalRevenue.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">+18.2% from last month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Ads</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalAds.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">+8.7% from last month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Clicks</CardTitle>
            <MousePointer className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalClicks.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">+25.3% from last month</p>
          </CardContent>
        </Card>
      </div>

      {/* Main Analytics */}
      <Tabs defaultValue="activity" className="space-y-4">
        <TabsList>
          <TabsTrigger value="activity">Activity Trends</TabsTrigger>
          <TabsTrigger value="platforms">Platform Performance</TabsTrigger>
          <TabsTrigger value="engagement">User Engagement</TabsTrigger>
        </TabsList>

        <TabsContent value="activity" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>User Activity Over Time</CardTitle>
                <CardDescription>Daily active users and new registrations</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={activityData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value) => new Date(value).toLocaleDateString()}
                    />
                    <YAxis />
                    <Tooltip labelFormatter={(value) => new Date(value).toLocaleDateString()} />
                    <Area
                      type="monotone"
                      dataKey="users"
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary))"
                      fillOpacity={0.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Revenue Trends</CardTitle>
                <CardDescription>Daily revenue from subscriptions and ads</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={activityData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value) => new Date(value).toLocaleDateString()}
                    />
                    <YAxis />
                    <Tooltip
                      labelFormatter={(value) => new Date(value).toLocaleDateString()}
                      formatter={(value) => [`$${value}`, 'Revenue']}
                    />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      stroke="hsl(var(--success))"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Ad Creation & Subscription Trends</CardTitle>
              <CardDescription>Compare ad creation with subscription growth</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={activityData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value) => new Date(value).toLocaleDateString()}
                  />
                  <YAxis />
                  <Tooltip labelFormatter={(value) => new Date(value).toLocaleDateString()} />
                  <Bar dataKey="ads" fill="hsl(var(--info))" />
                  <Bar dataKey="subscriptions" fill="hsl(var(--warning))" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="platforms" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Platform Distribution</CardTitle>
                <CardDescription>User distribution across platforms</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={platformData}
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      dataKey="users"
                      label={({ platform, percent }) =>
                        `${platform} ${(percent * 100).toFixed(0)}%`
                      }
                    >
                      {platformData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={platformColors[index % platformColors.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Revenue by Platform</CardTitle>
                <CardDescription>Revenue performance comparison</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={platformData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="platform" />
                    <YAxis />
                    <Tooltip formatter={(value) => [`$${value}`, 'Revenue']} />
                    <Bar dataKey="revenue" fill="hsl(var(--success))" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {platformData.map((platform) => (
              <Card key={platform.platform}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{platform.platform}</CardTitle>
                  <Globe className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="text-2xl font-bold">{platform.users.toLocaleString()}</div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <div>{platform.ads} ads created</div>
                    <div>{platform.clicks.toLocaleString()} clicks</div>
                    <div>${platform.revenue.toLocaleString()} revenue</div>
                  </div>
                  <Progress value={(platform.users / totalUsers) * 100} className="h-2" />
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="engagement" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {engagementMetrics.map((metric) => (
              <Card key={metric.metric}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{metric.metric}</CardTitle>
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    {metric.metric.includes('Rate') || metric.metric.includes('Conversion')
                      ? `${metric.value}%`
                      : metric.metric.includes('Value')
                        ? `$${metric.value}`
                        : metric.value.toLocaleString()}
                  </div>
                  <div className="flex items-center text-xs">
                    <span
                      className={`flex items-center ${
                        metric.change > 0 ? 'text-success' : 'text-destructive'
                      }`}
                    >
                      <TrendingUp
                        className={`h-3 w-3 mr-1 ${metric.change < 0 ? 'rotate-180' : ''}`}
                      />
                      {Math.abs(metric.change)}%
                    </span>
                    <span className="text-muted-foreground ml-1">{metric.period}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Engagement Insights</CardTitle>
              <CardDescription>
                Key insights about user behavior and engagement patterns
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h4 className="font-medium">Peak Activity Hours</h4>
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">9:00 AM - 11:00 AM</span>
                      <span className="text-sm font-medium">32% of daily activity</span>
                    </div>
                    <Progress value={32} className="h-2" />

                    <div className="flex justify-between items-center">
                      <span className="text-sm">2:00 PM - 4:00 PM</span>
                      <span className="text-sm font-medium">28% of daily activity</span>
                    </div>
                    <Progress value={28} className="h-2" />

                    <div className="flex justify-between items-center">
                      <span className="text-sm">7:00 PM - 9:00 PM</span>
                      <span className="text-sm font-medium">25% of daily activity</span>
                    </div>
                    <Progress value={25} className="h-2" />
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="font-medium">User Retention<InfoTip term="adminRetention" /></h4>
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Day 1 Retention</span>
                      <span className="text-sm font-medium">78%</span>
                    </div>
                    <Progress value={78} className="h-2" />

                    <div className="flex justify-between items-center">
                      <span className="text-sm">Day 7 Retention</span>
                      <span className="text-sm font-medium">45%</span>
                    </div>
                    <Progress value={45} className="h-2" />

                    <div className="flex justify-between items-center">
                      <span className="text-sm">Day 30 Retention</span>
                      <span className="text-sm font-medium">23%</span>
                    </div>
                    <Progress value={23} className="h-2" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};
