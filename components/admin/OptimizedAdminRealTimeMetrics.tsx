import React, { memo, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useAdminRealTimeAnalytics } from '@/hooks/useAdminRealTimeAnalytics';
import LoadingState from '@/components/ui/loading-state';
import { ErrorState, ConnectionStatus } from '@/components/ui/error-state';
import {
  Users,
  Target,
  DollarSign,
  TrendingUp,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Activity,
  Clock,
  Database,
  Server,
  HardDrive,
  Globe,
} from 'lucide-react';

const AdminRealTimeMetrics: React.FC = memo(() => {
  const { metrics, loading, connected, refreshMetrics, isAdmin } = useAdminRealTimeAnalytics();

  // Memoized formatters to prevent re-creation on every render
  const formatCurrency = useMemo(
    () => (amount: number) => {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
      }).format(amount);
    },
    [],
  );

  const formatTimeAgo = useMemo(
    () => (timestamp: Date) => {
      const seconds = Math.floor((Date.now() - timestamp.getTime()) / 1000);
      if (seconds < 60) return `${seconds}s ago`;
      const minutes = Math.floor(seconds / 60);
      if (minutes < 60) return `${minutes}m ago`;
      return `${Math.floor(minutes / 60)}h ago`;
    },
    [],
  );

  // Memoized helper functions
  const getSystemHealthIcon = useMemo(
    () => (status: string) => {
      switch (status) {
        case 'healthy':
          return <CheckCircle className="h-4 w-4 text-green-500" />;
        case 'degraded':
          return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
        case 'down':
          return <XCircle className="h-4 w-4 text-red-500" />;
        default:
          return <CheckCircle className="h-4 w-4 text-green-500" />;
      }
    },
    [],
  );

  const getSeverityColor = useMemo(
    () => (severity: string) => {
      switch (severity) {
        case 'high':
          return 'bg-red-100 text-red-800 border-red-200';
        case 'medium':
          return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'low':
          return 'bg-green-100 text-green-800 border-green-200';
        default:
          return 'bg-gray-100 text-gray-800 border-gray-200';
      }
    },
    [],
  );

  // Memoized metric cards data
  const metricCards = useMemo(
    () => [
      {
        title: 'Total Users',
        value: metrics.totalUsers,
        subtitle: `${metrics.activeUsers} active subscriptions`,
        icon: <Users className="h-8 w-8 text-blue-600" />,
        cardClass: 'border-blue-200 bg-gradient-to-br from-blue-50 to-transparent',
        textClass: 'text-blue-600',
      },
      {
        title: 'Total Ads',
        value: metrics.totalAds,
        subtitle: `${metrics.pendingApprovals} pending approval`,
        icon: <Target className="h-8 w-8 text-green-600" />,
        cardClass: 'border-green-200 bg-gradient-to-br from-green-50 to-transparent',
        textClass: 'text-green-600',
      },
      {
        title: 'Total Revenue',
        value: formatCurrency(metrics.totalRevenue),
        subtitle: `+${metrics.monthlyGrowth}% this month`,
        icon: <DollarSign className="h-8 w-8 text-purple-600" />,
        cardClass: 'border-purple-200 bg-gradient-to-br from-purple-50 to-transparent',
        textClass: 'text-purple-600',
      },
      {
        title: 'Growth Rate',
        value: `${metrics.monthlyGrowth}%`,
        subtitle: 'Monthly growth',
        icon: <TrendingUp className="h-8 w-8 text-orange-600" />,
        cardClass: 'border-orange-200 bg-gradient-to-br from-orange-50 to-transparent',
        textClass: 'text-orange-600',
      },
    ],
    [metrics, formatCurrency],
  );

  // System health data
  const systemHealthItems = useMemo(
    () => [
      {
        name: 'Database',
        status: metrics.systemHealth.database,
        icon: <Database className="h-4 w-4" />,
      },
      {
        name: 'API',
        status: metrics.systemHealth.api,
        icon: <Server className="h-4 w-4" />,
      },
      {
        name: 'Storage',
        status: metrics.systemHealth.storage,
        icon: <HardDrive className="h-4 w-4" />,
      },
    ],
    [metrics.systemHealth],
  );

  if (!isAdmin) {
    return (
      <ErrorState
        type="permission"
        title="Access Denied"
        message="Admin privileges required to view this dashboard."
        showRetry={false}
      />
    );
  }

  if (loading) {
    return <LoadingState type="metrics" />;
  }

  return (
    <div className="space-y-6" role="main" aria-label="Admin Real-time Metrics Dashboard">
      {/* Connection Status & Refresh */}
      <div className="flex items-center justify-between">
        <ConnectionStatus isConnected={connected} />
        <Button
          variant="outline"
          size="sm"
          onClick={refreshMetrics}
          disabled={loading}
          aria-label="Refresh metrics data"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Key Admin Metrics */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
        role="group"
        aria-label="Key metrics"
      >
        {metricCards.map((card, index) => (
          <Card key={index} className={card.cardClass}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{card.title}</p>
                  <p
                    className={`text-2xl font-bold ${card.textClass}`}
                    aria-label={`${card.title}: ${card.value}`}
                  >
                    {card.value}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">{card.subtitle}</p>
                </div>
                <div aria-hidden="true">{card.icon}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* System Health & Platform Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* System Health */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              System Health
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {systemHealthItems.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {item.icon}
                  <span className="text-sm">{item.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  {getSystemHealthIcon(item.status)}
                  <Badge
                    variant="outline"
                    className={
                      item.status === 'healthy'
                        ? 'border-green-200 text-green-800'
                        : 'border-yellow-200 text-yellow-800'
                    }
                    aria-label={`${item.name} status: ${item.status}`}
                  >
                    {item.status}
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Platform Metrics */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-5 w-5" />
              Platform Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {Object.entries(metrics.platformMetrics).map(([platform, data]) => (
              <div key={platform} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium capitalize">
                    {platform.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={
                        data.status === 'active'
                          ? 'border-green-200 text-green-800'
                          : 'border-red-200 text-red-800'
                      }
                      aria-label={`${platform} status: ${data.status}`}
                    >
                      {data.status}
                    </Badge>
                  </div>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{data.ads} ads</span>
                  <span>{formatCurrency(data.revenue)}</span>
                </div>
                <Progress
                  value={(data.ads / Math.max(metrics.totalAds, 1)) * 100}
                  className="h-1"
                  aria-label={`${platform} performance: ${((data.ads / Math.max(metrics.totalAds, 1)) * 100).toFixed(1)}%`}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Recent Admin Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Recent System Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3" role="log" aria-label="System activity log">
            {metrics.recentActivity.length > 0 ? (
              metrics.recentActivity.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-2 h-2 rounded-full ${
                        activity.severity === 'high'
                          ? 'bg-red-500'
                          : activity.severity === 'medium'
                            ? 'bg-yellow-500'
                            : 'bg-green-500'
                      }`}
                      aria-label={`${activity.severity} severity`}
                    />
                    <div>
                      <p className="text-sm font-medium">{activity.description}</p>
                      <p className="text-xs text-muted-foreground capitalize">
                        {activity.type.replace('_', ' ')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={getSeverityColor(activity.severity || 'low')}>
                      {activity.severity || 'low'}
                    </Badge>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      <time dateTime={activity.timestamp.toISOString()}>
                        {formatTimeAgo(activity.timestamp)}
                      </time>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">No recent activity</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
});

AdminRealTimeMetrics.displayName = 'AdminRealTimeMetrics';

export default AdminRealTimeMetrics;
