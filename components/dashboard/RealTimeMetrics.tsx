import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useRealTimeAnalytics } from '@/hooks/useRealTimeAnalytics';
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

const RealTimeMetrics: React.FC = () => {
  const { metrics, loading, connected, refreshMetrics } = useRealTimeAnalytics();

  const formatTimeAgo = (timestamp: Date) => {
    const seconds = Math.floor((Date.now() - timestamp.getTime()) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    return `${Math.floor(minutes / 60)}h ago`;
  };

  return (
    <div className="space-y-6">
      {/* Connection Status & Refresh */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'} animate-pulse`}
          />
          <span className="text-sm text-muted-foreground">
            {connected ? 'Live' : 'Connecting...'}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={refreshMetrics} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Active Visitors</p>
                <p className="text-2xl font-bold text-primary">{metrics.activeVisitors}</p>
              </div>
              <Users className="h-8 w-8 text-primary" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-blue-200 bg-gradient-to-br from-blue-50 to-transparent dark:border-blue-800 dark:from-blue-900/20">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Today's Views</p>
                <p className="text-2xl font-bold text-blue-600">{metrics.todayViews}</p>
              </div>
              <Eye className="h-8 w-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-green-200 bg-gradient-to-br from-green-50 to-transparent dark:border-green-800 dark:from-green-900/20">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Today's Clicks</p>
                <p className="text-2xl font-bold text-green-600">{metrics.todayClicks}</p>
              </div>
              <MousePointer className="h-8 w-8 text-green-600" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-orange-200 bg-gradient-to-br from-orange-50 to-transparent dark:border-orange-800 dark:from-orange-900/20">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Live CTR</p>
                <p className="text-2xl font-bold text-orange-600">
                  {metrics.liveClickRate.toFixed(1)}%
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>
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
                    <span className="text-sm">{metrics.topPerformingAd.views} views</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <MousePointer className="h-4 w-4 text-green-500" />
                    <span className="text-sm">{metrics.topPerformingAd.clicks} clicks</span>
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
          <div className="space-y-3">
            {metrics.recentActivity.length > 0 ? (
              metrics.recentActivity.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between py-2 border-b border-border/50 last:border-0"
                >
                  <div className="flex items-center gap-3">
                    {activity.type === 'click' ? (
                      <MousePointer className="h-4 w-4 text-green-500" />
                    ) : (
                      <Eye className="h-4 w-4 text-blue-500" />
                    )}
                    <div>
                      <p className="text-sm font-medium">
                        {activity.type === 'click' ? 'Click' : 'View'} on "{activity.adTitle}"
                      </p>
                      {activity.location && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Globe className="h-3 w-3" />
                          {activity.location}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {formatTimeAgo(activity.timestamp)}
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
};

export default RealTimeMetrics;
