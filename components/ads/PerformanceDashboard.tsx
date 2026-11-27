import { InfoTip } from '@/components/ui/info-tip';
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Play,
  Pause,
  Eye,
  MousePointer,
  TrendingUp,
  DollarSign,
  Users,
  BarChart3,
} from 'lucide-react';
import { calculateClickRate } from '@/utils/metrics';

interface PlatformPerformance {
  platform: string;
  platformName: string;
  platformIcon: string;
  status: 'published' | 'paused' | 'failed' | 'pending';
  metrics?: {
    impressions?: number;
    clicks?: number;
    spend?: number;
    reach?: number;
    ctr?: string;
    cpc?: string;
    conversions?: number;
  };
  campaignId?: string;
  error?: string;
}

interface PerformanceDashboardProps {
  platforms: PlatformPerformance[];
  isReadOnly?: boolean;
  onRefreshMetrics?: () => void;
  onPauseResume?: (platform: string, action: 'pause' | 'resume') => void;
}

export const PerformanceDashboard = ({
  platforms,
  isReadOnly = false,
  onRefreshMetrics,
  onPauseResume,
}: PerformanceDashboardProps) => {
  const [refreshing, setRefreshing] = useState(false);

  const getTotalMetrics = () => {
    return platforms.reduce(
      (total, platform) => {
        const metrics = platform.metrics || {};
        return {
          impressions: total.impressions + (metrics.impressions || 0),
          clicks: total.clicks + (metrics.clicks || 0),
          spend: total.spend + parseFloat(metrics.spend?.toString() || '0'),
          reach: total.reach + (metrics.reach || 0),
        };
      },
      { impressions: 0, clicks: 0, spend: 0, reach: 0 },
    );
  };

  const totalMetrics = getTotalMetrics();
  const totalCTR = calculateClickRate(totalMetrics.impressions, totalMetrics.clicks).toFixed(2);

  const handleRefresh = async () => {
    if (onRefreshMetrics) {
      setRefreshing(true);
      await onRefreshMetrics();
      setRefreshing(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'paused':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'failed':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(amount);
  };

  return (
    <div className="space-y-6">
      {/* Overall Performance Summary */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5" />
              Campaign Performance
            </CardTitle>
            <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
              <TrendingUp className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Metrics
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <div className="flex items-center justify-center mb-2">
                <Eye className="w-5 h-5 text-blue-600" />
              </div>
              <p className="text-2xl font-bold text-blue-600">
                {formatNumber(totalMetrics.impressions)}
              </p>
              <p className="text-sm text-blue-600">Impressions<InfoTip term="impressions" /></p>
            </div>

            <div className="text-center p-4 bg-green-50 rounded-lg">
              <div className="flex items-center justify-center mb-2">
                <MousePointer className="w-5 h-5 text-green-600" />
              </div>
              <p className="text-2xl font-bold text-green-600">
                {formatNumber(totalMetrics.clicks)}
              </p>
              <p className="text-sm text-green-600">Clicks</p>
            </div>

            <div className="text-center p-4 bg-purple-50 rounded-lg">
              <div className="flex items-center justify-center mb-2">
                <TrendingUp className="w-5 h-5 text-purple-600" />
              </div>
              <p className="text-2xl font-bold text-purple-600">{totalCTR}%</p>
              <p className="text-sm text-purple-600">CTR<InfoTip term="ctr" /></p>
            </div>

            <div className="text-center p-4 bg-orange-50 rounded-lg">
              <div className="flex items-center justify-center mb-2">
                <DollarSign className="w-5 h-5 text-orange-600" />
              </div>
              <p className="text-2xl font-bold text-orange-600">
                {formatCurrency(totalMetrics.spend)}
              </p>
              <p className="text-sm text-orange-600">Spend<InfoTip term="spend" /></p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Platform Performance Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {platforms.map((platform) => (
          <Card key={platform.platform} className="relative">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{platform.platformIcon}</span>
                  <div>
                    <h4 className="font-medium">{platform.platformName}</h4>
                    <Badge className={getStatusColor(platform.status)}>
                      {platform.status.charAt(0).toUpperCase() + platform.status.slice(1)}
                    </Badge>
                  </div>
                </div>

                {!isReadOnly &&
                  (platform.status === 'published' || platform.status === 'paused') && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        onPauseResume?.(
                          platform.platform,
                          platform.status === 'published' ? 'pause' : 'resume',
                        )
                      }
                    >
                      {platform.status === 'published' ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                    </Button>
                  )}
              </div>

              {platform.status === 'failed' && platform.error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                  <strong>Error:</strong> {platform.error}
                </div>
              )}

              {platform.metrics && platform.status === 'published' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Impressions:<InfoTip term="impressions" /></span>
                      <span className="font-medium">
                        {formatNumber(platform.metrics.impressions || 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Clicks:</span>
                      <span className="font-medium">
                        {formatNumber(platform.metrics.clicks || 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">CTR:<InfoTip term="ctr" /></span>
                      <span className="font-medium">{platform.metrics.ctr || '0.00'}%</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">CPC:<InfoTip term="cpc" /></span>
                      <span className="font-medium">${platform.metrics.cpc || '0.00'}</span>
                    </div>
                  </div>

                  {platform.metrics.reach && (
                    <div className="pt-2 border-t">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          Reach:
                        </span>
                        <span className="font-medium">{formatNumber(platform.metrics.reach)}</span>
                      </div>
                    </div>
                  )}

                  {platform.metrics.spend && (
                    <div className="pt-2 border-t">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground flex items-center gap-1">
                          <DollarSign className="w-3 h-3" />
                          Spend:
                        </span>
                        <span className="font-medium">
                          {formatCurrency(parseFloat(platform.metrics.spend.toString()))}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {platform.status === 'pending' && (
                <div className="text-center py-4 text-muted-foreground">
                  <div className="animate-pulse">Publishing in progress...</div>
                </div>
              )}

              {platform.status === 'paused' && (
                <div className="text-center py-4 text-orange-600">
                  <div>Campaign is paused</div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {platforms.length === 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <BarChart3 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium mb-2">No Active Campaigns</h3>
            <p className="text-muted-foreground">
              Publish your ad to advertising platforms to see performance metrics here.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
