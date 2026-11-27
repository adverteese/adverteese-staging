import React, { memo, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useRealTimeAnalytics } from '@/hooks/useRealTimeAnalytics';
import LoadingState from '@/components/ui/loading-state';
import { ConnectionStatus } from '@/components/ui/error-state';
import {
  Activity,
  Eye,
  MousePointer,
  TrendingUp,
  RefreshCw,
  Users,
  Clock,
  Globe,
  Zap,
} from 'lucide-react';
import { calculateClickRate } from '@/utils/metrics';

const RealTimeMetrics: React.FC = memo(() => {
  const { metrics, loading, connected, refreshMetrics } = useRealTimeAnalytics();

  // Memoized time formatter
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

  // Memoized metric cards data
  const metricCards = useMemo(
    () => [
      {
        title: 'Active Visitors',
        value: metrics.activeVisitors,
        icon: <Users className="h-8 w-8 text-primary" />,
        cardClass: 'border-primary/20 bg-gradient-to-br from-primary/5 to-transparent',
        ariaLabel: `${metrics.activeVisitors} active visitors currently on the platform`,
      },
      {
        title: "Today's Views",
        value: metrics.todayViews,
        icon: <Eye className="h-8 w-8 text-blue-600" />,
        cardClass:
          'border-blue-200 bg-gradient-to-br from-blue-50 to-transparent dark:border-blue-800 dark:from-blue-900/20',
        textClass: 'text-blue-600',
        ariaLabel: `${metrics.todayViews} total views received today`,
      },
      {
        title: "Today's Clicks",
        value: metrics.todayClicks,
        icon: <MousePointer className="h-8 w-8 text-green-600" />,
        cardClass:
          'border-green-200 bg-gradient-to-br from-green-50 to-transparent dark:border-green-800 dark:from-green-900/20',
        textClass: 'text-green-600',
        ariaLabel: `${metrics.todayClicks} total clicks received today`,
      },
      {
        title: 'Live CTR',
        value: `${metrics.liveClickRate.toFixed(1)}%`,
        icon: <TrendingUp className="h-8 w-8 text-orange-600" />,
        cardClass:
          'border-orange-200 bg-gradient-to-br from-orange-50 to-transparent dark:border-orange-800 dark:from-orange-900/20',
        textClass: 'text-orange-600',
        ariaLabel: `${metrics.liveClickRate.toFixed(1)}% click-through rate`,
      },
    ],
    [metrics],
  );

  if (loading) {
    return <LoadingState type="metrics" />;
  }

  return (
    <div className="space-y-6" role="main" aria-label="Real-time Analytics Dashboard">
      {/* Connection Status & Refresh */}
      <div className="flex items-center justify-between">
        <ConnectionStatus isConnected={connected} />
        <Button
          variant="outline"
          size="sm"
          onClick={refreshMetrics}
          disabled={loading}
          aria-label="Refresh real-time metrics"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Live Metrics Grid */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
        role="group"
        aria-label="Live metrics"
      >
        {metricCards.map((card, index) => (
          <Card key={index} className={card.cardClass}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{card.title}</p>
                  <p
                    className={`text-2xl font-bold ${card.textClass || 'text-primary'}`}
                    aria-label={card.ariaLabel}
                  >
                    {card.value}
                  </p>
                </div>
                <div aria-hidden="true">{card.icon}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Top Performing Ad */}
      {metrics.topPerformingAd && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-yellow-500" />
              Top Performer Today
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div>
                <h4 className="font-medium">{metrics.topPerformingAd.title}</h4>
                <div className="flex items-center gap-4 mt-2">
                  <div className="flex items-center gap-1">
                    <Eye className="h-4 w-4 text-blue-500" />
                    <span className="text-sm" aria-label={`${metrics.topPerformingAd.views} views`}>
                      {metrics.topPerformingAd.views} views
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <MousePointer className="h-4 w-4 text-green-500" />
                    <span
                      className="text-sm"
                      aria-label={`${metrics.topPerformingAd.clicks} clicks`}
                    >
                      {metrics.topPerformingAd.clicks} clicks
                    </span>
                  </div>
                  <Badge variant="secondary">
                    {calculateClickRate(
                      metrics.topPerformingAd.views,
                      metrics.topPerformingAd.clicks,
                    ).toFixed(1)}
                    % CTR
                  </Badge>
                </div>
              </div>
              <Progress
                value={calculateClickRate(
                  metrics.topPerformingAd.views,
                  metrics.topPerformingAd.clicks,
                )}
                className="h-2"
                aria-label={`Performance: ${calculateClickRate(metrics.topPerformingAd.views, metrics.topPerformingAd.clicks).toFixed(1)}% click-through rate`}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Live Activity Feed
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3" role="log" aria-label="Live activity feed">
            {metrics.recentActivity.length > 0 ? (
              metrics.recentActivity.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                >
                  <div className="flex items-center gap-3">
                    {activity.type === 'click' ? (
                      <MousePointer className="h-4 w-4 text-green-500" aria-label="Click event" />
                    ) : (
                      <Eye className="h-4 w-4 text-blue-500" aria-label="View event" />
                    )}
                    <div>
                      <p className="text-sm font-medium">
                        {activity.type === 'click' ? 'Click' : 'View'} on "{activity.adTitle}"
                      </p>
                      {activity.location && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Globe className="h-3 w-3" />
                          <span aria-label={`Location: ${activity.location}`}>
                            {activity.location}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <time dateTime={activity.timestamp.toISOString()}>
                      {formatTimeAgo(activity.timestamp)}
                    </time>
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

RealTimeMetrics.displayName = 'RealTimeMetrics';

export default RealTimeMetrics;
