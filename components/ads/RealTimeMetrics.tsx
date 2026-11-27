import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useRealTimeAnalytics } from '@/hooks/useRealTimeAnalytics';
import {
  Activity,
  Eye,
  MousePointer,
  TrendingUp,
  Users,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { calculateClickRate } from '@/utils/metrics';

export const RealTimeMetrics = () => {
  const { metrics, loading, connected, refreshMetrics } = useRealTimeAnalytics();

  return (
    <div className="space-y-6">
      {/* Connection Status */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {connected ? (
            <>
              <Wifi className="w-4 h-4 text-green-500" />
              <span className="text-sm text-green-600 dark:text-green-400">
                Live Updates Active
              </span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-red-500" />
              <span className="text-sm text-red-600 dark:text-red-400">Connection Lost</span>
            </>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={refreshMetrics} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Real-time Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <Users className="w-4 h-4 text-blue-600" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">Active Visitors</p>
                <p className="text-2xl font-bold">{metrics.activeVisitors}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <Eye className="w-4 h-4 text-green-600" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">Today's Views</p>
                <p className="text-2xl font-bold">{metrics.todayViews}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <MousePointer className="w-4 h-4 text-purple-600" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">Today's Clicks</p>
                <p className="text-2xl font-bold">{metrics.todayClicks}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-orange-600" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">Click Rate</p>
                <p className="text-2xl font-bold">{metrics.liveClickRate.toFixed(1)}%</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Performing Ad */}
      {metrics.topPerformingAd && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5" />
              Top Performing Ad
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <h4 className="font-medium">{metrics.topPerformingAd.title}</h4>
              <div className="flex gap-4 text-sm text-muted-foreground">
                <span>{metrics.topPerformingAd.views} views</span>
                <span>{metrics.topPerformingAd.clicks} clicks</span>
                <span>
                  {calculateClickRate(
                    metrics.topPerformingAd.views,
                    metrics.topPerformingAd.clicks,
                  ).toFixed(1)}
                  % CTR
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Recent Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 max-h-64 overflow-y-auto">
            {metrics.recentActivity.length > 0 ? (
              metrics.recentActivity.map((activity) => (
                <div key={activity.id} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Badge variant={activity.type === 'click' ? 'default' : 'secondary'}>
                      {activity.type}
                    </Badge>
                    <span className="truncate max-w-48">{activity.adTitle}</span>
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {activity.timestamp.toLocaleTimeString()}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground text-center py-8">No recent activity</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
