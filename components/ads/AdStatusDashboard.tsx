// @ts-nocheck
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Activity,
  Eye,
  BarChart3,
  Play,
  Pause,
  AlertCircle,
  CheckCircle,
  Clock,
  TrendingUp,
} from 'lucide-react';
import type { AdPlatformPublication, PublishingPlatform } from '@/types/adPublications';
import { PUBLISHING_PLATFORMS } from '@/constants/platforms';
import { PlatformIcon } from '@/components/platforms/PlatformIcon';

const PLATFORM_METADATA_BY_ID = new Map(
  PUBLISHING_PLATFORMS.map((platform) => [platform.id, platform]),
);

const FIELD_LABELS: Record<string, string> = {
  platform_enabled: 'Platform enabled',
  access_token: 'Access token',
  refresh_token: 'Refresh token',
  access_token_or_refresh_token: 'Access token or refresh token',
  api_key: 'API key',
  api_secret: 'API secret',
  developer_token: 'Developer token',
  client_id: 'Client ID',
  client_secret: 'Client secret',
};

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const parseNumeric = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length > 0) {
    const normalized = value.replace(/[^0-9.+-]/g, '');
    if (normalized.length === 0) return undefined;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

const toStringList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter((entry) => entry.length > 0);
};

const formatFieldLabel = (field: string): string => {
  const normalized = field.trim();
  if (!normalized) return field;
  if (FIELD_LABELS[normalized]) return FIELD_LABELS[normalized];
  return normalized
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const extractFailureContext = (
  publication: AdPlatformPublication,
): {
  missingFieldLabels: string[];
  wallet: { required: number; available: number; currency: string } | null;
} => {
  const metadata = asRecord(publication.metadata);
  if (!metadata) {
    return { missingFieldLabels: [], wallet: null };
  }

  const lastPreflightBlock = asRecord(metadata.last_preflight_block);
  const details =
    asRecord(metadata.details) ??
    asRecord(lastPreflightBlock?.details) ??
    {};
  const billingSummary =
    asRecord(metadata.billing_summary) ??
    asRecord(lastPreflightBlock?.billing_summary) ??
    null;

  const missingFieldLabels = toStringList(details.missingFields).map(formatFieldLabel);

  const requiredAmount =
    parseNumeric(details.requiredAmount) ??
    parseNumeric(billingSummary?.estimatedTotalCharge);
  const availableAmount =
    parseNumeric(details.availableAmount) ??
    parseNumeric(billingSummary?.availableWalletBalance);
  const currency =
    (typeof details.currency === 'string' && details.currency.trim()) ||
    (typeof billingSummary?.currency === 'string' && billingSummary.currency.trim()) ||
    'USD';

  const wallet = requiredAmount !== undefined && availableAmount !== undefined
    ? {
      required: requiredAmount,
      available: availableAmount,
      currency,
    }
    : null;

  return { missingFieldLabels, wallet };
};

interface AdStatusDashboardProps {
  adTitle: string;
  publications: AdPlatformPublication[];
  unattemptedPlatforms?: PublishingPlatform[];
  isReadOnly?: boolean;
  onPauseResume?: (publication: AdPlatformPublication, action: 'pause' | 'resume') => void;
  onRetryPlatform?: (platform: PublishingPlatform) => Promise<void> | void;
  onRetryFailedAndNotStarted?: () => Promise<void> | void;
  onRefresh?: () => void;
  pauseResumeLoading?: Record<string, boolean>;
  retryLoading?: boolean;
}

export const AdStatusDashboard = ({
  adTitle,
  publications,
  unattemptedPlatforms = [],
  isReadOnly = false,
  onPauseResume,
  onRetryPlatform,
  onRetryFailedAndNotStarted,
  onRefresh,
  pauseResumeLoading,
  retryLoading = false,
}: AdStatusDashboardProps) => {
  const [refreshing, setRefreshing] = useState(false);

  const platformNames = {
    google_ads: 'Google Ads',
    facebook_ads: 'Facebook',
    instagram_ads: 'Instagram',
    tiktok_ads: 'TikTok',
    youtube_ads: 'YouTube',
  };

  const renderPlatformIcon = (platform: PublishingPlatform) => {
    const metadata = PLATFORM_METADATA_BY_ID.get(platform);
    if (!metadata) {
      return <span className="text-2xl">📊</span>;
    }

    return (
      <PlatformIcon
        icon={metadata.icon}
        name={metadata.name}
        size={24}
        className="h-6 w-6"
      />
    );
  };

  const formatNumber = (value: number) => Math.round(value).toLocaleString();
  const formatCurrency = (value: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  const formatPercentage = (value: number) => `${value.toFixed(2)}%`;

  const resolveNumeric = (...values: Array<unknown>): number | undefined => {
    for (const value of values) {
      const parsed = parseNumeric(value);
      if (parsed !== undefined) {
        return parsed;
      }
    }
    return undefined;
  };

  const summarizeMetrics = (publication: AdPlatformPublication) => {
    const latest = publication.latestMetrics;
    const performance = publication.metadata?.performance;

    const impressions = resolveNumeric(
      latest?.impressions,
      performance?.impressions,
      performance?.views,
    );
    const clicks = resolveNumeric(latest?.clicks, performance?.clicks);
    const spend = resolveNumeric(latest?.spend, performance?.spend);
    const ctr = resolveNumeric(latest?.ctr, performance?.ctr);
    const fetchedAt =
      latest?.fetched_at ?? (typeof performance?.fetchedAt === 'string' ? performance.fetchedAt : undefined);

    return {
      impressions: impressions ?? 0,
      clicks: clicks ?? 0,
      spend: spend ?? 0,
      ctr: ctr ?? undefined,
      fetchedAt,
    };
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-green-100 text-green-800';
      case 'publishing':
        return 'bg-blue-100 text-blue-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'paused':
        return 'bg-blue-100 text-blue-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'expired':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'published':
        return <CheckCircle className="w-4 h-4" />;
      case 'publishing':
        return <Activity className="w-4 h-4 animate-spin" />;
      case 'pending':
        return <Clock className="w-4 h-4" />;
      case 'paused':
        return <Pause className="w-4 h-4" />;
      case 'failed':
        return <AlertCircle className="w-4 h-4" />;
      case 'expired':
        return <Clock className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  const handleRefresh = async () => {
    if (onRefresh) {
      setRefreshing(true);
      await onRefresh();
      setRefreshing(false);
    }
  };

  const getOverallProgress = () => {
    const total = publications.length + unattemptedPlatforms.length;
    const completed = publications.filter((p) =>
      ['published', 'failed', 'paused', 'expired'].includes(p.status)
    ).length;
    return total > 0 ? (completed / total) * 100 : 0;
  };

  const failedCount = publications.filter((p) => p.status === 'failed').length;
  const processingCount =
    publications.filter((p) => ['pending', 'publishing'].includes(p.status)).length +
    unattemptedPlatforms.length;
  const publishedCount = publications.filter((p) => p.status === 'published').length;
  const totalPlatformCount = publications.length + unattemptedPlatforms.length;

  const getDaysRemaining = (expiresAt: string) => {
    const now = new Date();
    const expires = new Date(expiresAt);
    const diffTime = expires.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  return (
    <div className="space-y-6">
      {/* Overall Status Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Activity className="w-5 h-5" />
                Publishing Status
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">{adTitle}</p>
            </div>
            <div className="flex items-center gap-2">
              {isReadOnly && (
                <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200">
                  Read Only
                </Badge>
              )}
              {!isReadOnly && (failedCount > 0 || unattemptedPlatforms.length > 0) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void onRetryFailedAndNotStarted?.()}
                  disabled={retryLoading}
                >
                  {retryLoading ? (
                    <Activity className="w-4 h-4 animate-spin" />
                  ) : (
                    <AlertCircle className="w-4 h-4" />
                  )}
                  Retry Failed + Not Started
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? (
                  <Activity className="w-4 h-4 animate-spin" />
                ) : (
                  <TrendingUp className="w-4 h-4" />
                )}
                Refresh
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <span>Publishing Progress</span>
                <span>
                  {publishedCount}/{totalPlatformCount} platforms published
                </span>
              </div>
              <Progress value={getOverallProgress()} className="h-2" />
            </div>

            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-green-600">
                  {publishedCount}
                </p>
                <p className="text-sm text-muted-foreground">Published</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-blue-600">
                  {processingCount}
                </p>
                <p className="text-sm text-muted-foreground">Processing</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-red-600">
                  {failedCount}
                </p>
                <p className="text-sm text-muted-foreground">Failed</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Platform Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {publications.map((publication) => {
          const metrics = summarizeMetrics(publication);
          const failureContext = extractFailureContext(publication);
          const hasMetrics =
            metrics.impressions > 0 || metrics.clicks > 0 || metrics.spend > 0 || metrics.ctr !== undefined;
          const isActionableStatus =
            publication.status === 'published' || publication.status === 'paused';
          const isLoading = Boolean(pauseResumeLoading?.[publication.id]);
          const missingCampaign = !publication.platform_campaign_id;

          return (
            <Card key={publication.platform} className="relative">
              <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  {renderPlatformIcon(publication.platform)}
                  <div>
                    <h4 className="font-medium">
                      {platformNames[publication.platform] || publication.platform}
                    </h4>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge className={getStatusColor(publication.status)}>
                        <div className="flex items-center gap-1">
                          {getStatusIcon(publication.status)}
                          <span className="capitalize">{publication.status.replace('_', ' ')}</span>
                        </div>
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!isReadOnly && publication.status === 'failed' && onRetryPlatform && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void onRetryPlatform(publication.platform)}
                      disabled={retryLoading}
                    >
                      {retryLoading ? (
                        <Activity className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      Retry
                    </Button>
                  )}
                  {!isReadOnly && isActionableStatus && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={missingCampaign || isLoading}
                      title={
                        missingCampaign
                          ? 'Waiting for campaign reference. Refresh after publishing completes.'
                          : undefined
                      }
                      onClick={() =>
                        onPauseResume?.(
                          publication,
                          publication.status === 'published' ? 'pause' : 'resume',
                        )
                      }
                    >
                      {isLoading ? (
                        <Activity className="w-3 h-3 animate-spin" />
                      ) : publication.status === 'published' ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                    </Button>
                  )}
                </div>
              </div>

              {publication.status === 'failed' && publication.error_message && (
                <div className="mt-3 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                  <strong>Error:</strong> {publication.error_message}
                  {failureContext.missingFieldLabels.length > 0 && (
                    <div className="mt-2 text-xs text-red-800">
                      Missing config fields: {failureContext.missingFieldLabels.join(', ')}.
                    </div>
                  )}
                  {failureContext.wallet && (
                    <div className="mt-2 space-y-0.5 text-xs text-red-800">
                      <p>
                        Required:{' '}
                        {formatCurrency(failureContext.wallet.required, failureContext.wallet.currency)}
                      </p>
                      <p>
                        Available:{' '}
                        {formatCurrency(failureContext.wallet.available, failureContext.wallet.currency)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {publication.published_at && (
                <div className="mt-3 text-xs text-muted-foreground">
                  <p>Published: {new Date(publication.published_at).toLocaleDateString()}</p>
                  {publication.expires_at && (
                    <p>
                      Expires: {new Date(publication.expires_at).toLocaleDateString()}
                      {getDaysRemaining(publication.expires_at) > 0 && (
                        <span className="ml-1 text-blue-600">
                          ({getDaysRemaining(publication.expires_at)} days left)
                        </span>
                      )}
                    </p>
                  )}
                </div>
              )}

              {publication.platform_ad_id && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Platform ID: {publication.platform_ad_id}
                </div>
              )}

              {hasMetrics && (
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    <span>{formatNumber(metrics.impressions)} impressions</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <BarChart3 className="w-3 h-3" />
                    <span>{formatNumber(metrics.clicks)} clicks</span>
                  </div>
                  {metrics.spend > 0 && (
                    <div className="flex items-center gap-1">
                      <TrendingUp className="w-3 h-3" />
                      <span>{formatCurrency(metrics.spend)} spend</span>
                    </div>
                  )}
                  {typeof metrics.ctr === 'number' && (
                    <div className="flex items-center gap-1">
                      <Activity className="w-3 h-3" />
                      <span>{formatPercentage(metrics.ctr)} CTR</span>
                    </div>
                  )}
                </div>
              )}

              {metrics.fetchedAt && (
                <div className="mt-2 text-[10px] text-muted-foreground">
                  Updated {new Date(metrics.fetchedAt).toLocaleString()}
                </div>
              )}
            </CardContent>
          </Card>
        );
        })}
        {unattemptedPlatforms.map((platform) => (
          <Card key={`unattempted-${platform}`} className="relative border-dashed">
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  {renderPlatformIcon(platform)}
                  <div>
                    <h4 className="font-medium">{platformNames[platform] || platform}</h4>
                    <Badge className={getStatusColor('pending')}>
                      <div className="flex items-center gap-1">
                        <Clock className="w-4 h-4" />
                        <span>Not started</span>
                      </div>
                    </Badge>
                    <p className="mt-2 text-xs text-muted-foreground">
                      No publication attempt is recorded yet for this platform.
                    </p>
                  </div>
                </div>
                {!isReadOnly && onRetryPlatform && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void onRetryPlatform(platform)}
                    disabled={retryLoading}
                  >
                    {retryLoading ? (
                      <Activity className="w-3 h-3 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    Start
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
