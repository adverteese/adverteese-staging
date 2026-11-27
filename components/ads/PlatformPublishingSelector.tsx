import { InfoTip } from '@/components/ui/info-tip';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/navigation';
import { Globe, Users, Crown, CheckCircle, AlertCircle } from 'lucide-react';
import { PUBLISHING_PLATFORMS, type PublishingPlatformMetadata } from '@/constants/platforms';
import { PlatformIcon } from '@/components/platforms/PlatformIcon';

type DefaultConnectionBillingStatus = 'verified' | 'unverified' | 'unknown' | 'error';

type DefaultConnectionDisplayRow = {
  accountName: string | null;
  billingStatus: DefaultConnectionBillingStatus;
  hasDefault: boolean;
};

type PlatformBlockReasonCode =
  | 'not_connected'
  | 'billing_not_verified'
  | 'admin_disabled'
  | 'plan_lacks_access';

type PlatformBlockReason = {
  code: PlatformBlockReasonCode;
  message: string;
};

interface PlatformPublishingSelectorProps {
  selectedPlatforms: string[];
  onPlatformsChange: (platforms: string[]) => void;
  maxPlatforms: number;
  allowedPlatforms: string[];
  visiblePlatforms: string[];
  connectedPlatforms?: string[];
  platformsLoading?: boolean;
  defaultConnections?: Partial<Record<string, DefaultConnectionDisplayRow>>;
  defaultConnectionsLoading?: boolean;
  showBillingStatus?: boolean;
  requireConnectedAccounts?: boolean;
}

export const PlatformPublishingSelector = ({
  selectedPlatforms,
  onPlatformsChange,
  maxPlatforms,
  allowedPlatforms,
  visiblePlatforms,
  connectedPlatforms = [],
  platformsLoading = false,
  defaultConnections = {},
  defaultConnectionsLoading = false,
  showBillingStatus = true,
  requireConnectedAccounts = true,
}: PlatformPublishingSelectorProps) => {
  const platforms: PublishingPlatformMetadata[] = PUBLISHING_PLATFORMS.filter(
    (platform) => !platform.hideInSelector,
  );

  // Free plan detection
  const isFreeUser = maxPlatforms === 0;
  const visiblePlatformSet = new Set(visiblePlatforms);
  const allowedPlatformSet = new Set(allowedPlatforms);
  const connectedPlatformSet = new Set(connectedPlatforms);

  const unlimitedPlatforms = maxPlatforms === -1 || maxPlatforms < 0;

  const handlePlatformToggle = (platformId: string, checked: boolean) => {
    if (checked) {
      if (unlimitedPlatforms || selectedPlatforms.length < maxPlatforms) {
        onPlatformsChange([...selectedPlatforms, platformId]);
      }
    } else {
      onPlatformsChange(selectedPlatforms.filter((id) => id !== platformId));
    }
  };

  const getPlatformStatus = (platform: PublishingPlatformMetadata) => {
    const isAllowed = allowedPlatformSet.has(platform.id);
    const isConnected = connectedPlatformSet.has(platform.id);
    const isSelected = selectedPlatforms.includes(platform.id);
    const canSelect = unlimitedPlatforms || selectedPlatforms.length < maxPlatforms || isSelected;
    const connection = defaultConnections[platform.id];
    const hasDefaultConnection = connection?.hasDefault === true;

    let blockReason: PlatformBlockReason | null = null;
    if (isFreeUser) {
      blockReason = {
        code: 'plan_lacks_access',
        message: 'Upgrade required',
      };
    } else if (!visiblePlatformSet.has(platform.id)) {
      blockReason = {
        code: 'admin_disabled',
        message: 'Disabled by admin',
      };
    } else if (!isAllowed) {
      blockReason = {
        code: 'plan_lacks_access',
        message: 'Not included in your plan',
      };
    } else if (requireConnectedAccounts && (!isConnected || !hasDefaultConnection)) {
      blockReason = {
        code: 'not_connected',
        message: 'Connect a default account',
      };
    } else if (
      requireConnectedAccounts &&
      showBillingStatus &&
      connection?.billingStatus !== 'verified'
    ) {
      blockReason = {
        code: 'billing_not_verified',
        message: 'Billing not verified',
      };
    }

    return {
      isAllowed,
      isConnected,
      isSelected,
      canSelect,
      blockReason,
      isDisabled: Boolean(blockReason) || (!canSelect && !isSelected),
    };
  };

  const getTierBadgeColor = (tier: string) => {
    switch (tier) {
      case 'basic':
        return 'bg-blue-100 text-blue-800';
      case 'premium':
        return 'bg-purple-100 text-purple-800';
      case 'enterprise':
        return 'bg-amber-100 text-amber-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getBillingBadgeClassName = (status: DefaultConnectionBillingStatus) => {
    switch (status) {
      case 'verified':
        return 'bg-emerald-100 text-emerald-800';
      case 'unverified':
        return 'bg-amber-100 text-amber-800';
      case 'error':
        return 'bg-red-100 text-red-800';
      case 'unknown':
      default:
        return 'bg-slate-100 text-slate-800';
    }
  };

  const getBillingLabel = (status: DefaultConnectionBillingStatus) => {
    switch (status) {
      case 'verified':
        return 'Billing verified';
      case 'unverified':
        return 'Needs billing';
      case 'error':
        return 'Billing error';
      case 'unknown':
      default:
        return 'Billing unknown';
    }
  };

  const renderPlatformGrid = () => {
    if (platformsLoading) {
      return (
        <div className="col-span-full flex flex-col items-center justify-center rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          <AlertCircle className="mb-2 h-5 w-5" />
          <p>Checking which platforms your admin enabled…</p>
        </div>
      );
    }

    if (platforms.length === 0) {
      return (
        <div className="col-span-full flex flex-col items-center justify-center rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          <AlertCircle className="mb-2 h-5 w-5" />
          <p>No publishing platforms are currently available.</p>
        </div>
      );
    }

    return platforms.map((platform) => {
      const status = getPlatformStatus(platform);

      return (
        <Card
          key={platform.id}
          className={`transition-all duration-200 ${
            status.isSelected
              ? 'ring-2 ring-primary bg-primary/5'
              : status.isDisabled
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:shadow-md cursor-pointer'
          }`}
          onClick={() => {
            if (!status.isDisabled && !isFreeUser) {
              handlePlatformToggle(platform.id, !status.isSelected);
            }
          }}
        >
          <CardContent className="p-4">
            <div className="flex items-start space-x-3">
              <Checkbox
                checked={status.isSelected}
                disabled={status.isDisabled}
                onCheckedChange={(checked) => handlePlatformToggle(platform.id, checked as boolean)}
                className="mt-1"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <PlatformIcon icon={platform.icon} name={platform.name} className="h-5 w-5" />
                  <h4 className="font-medium text-sm">{platform.name}</h4>
                  <Badge className={getTierBadgeColor(platform.tier_required)}>
                    Recommended: {platform.tier_required}
                  </Badge>
                </div>

                <p className="text-xs text-muted-foreground mb-2">{platform.description}</p>

                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                  <Users className="w-3 h-3" />
                  <span>{platform.reach}</span>
                </div>

                <div className="space-y-1">
                  {platform.features.slice(0, 2).map((feature, index) => (
                    <div key={index} className="text-xs text-muted-foreground">
                      - {feature}
                    </div>
                  ))}
                </div>

                {status.blockReason?.code === 'plan_lacks_access' && (
                  <div className="flex items-center gap-1 mt-2 text-xs text-amber-600">
                    <Crown className="w-3 h-3" />
                    <span>{status.blockReason.message}</span>
                  </div>
                )}
                {status.blockReason?.code === 'admin_disabled' && (
                  <p className="mt-2 text-xs text-muted-foreground">{status.blockReason.message}</p>
                )}
                {status.blockReason?.code === 'not_connected' && (
                  <div className="mt-2 text-xs text-amber-700">
                    Connect and set a default account in{' '}
                    <Link to="/settings/social-connections" className="underline">
                      Social Connections
                    </Link>
                  </div>
                )}
                {status.blockReason?.code === 'billing_not_verified' && (
                  <div className="mt-2 text-xs text-amber-700">
                    Verify billing in{' '}
                    <Link to="/settings/social-connections" className="underline">
                      Social Connections
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      );
    });
  };

  return (
    <div className="space-y-6">
      {isFreeUser && (
        <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <Crown className="w-6 h-6 text-amber-600" />
              <div>
                <h3 className="font-semibold text-amber-900">Platform Publishing Unavailable</h3>
                <p className="text-sm text-amber-700 mt-1">
                  Upgrade to a paid plan to publish your ads across multiple platforms and reach
                  millions of potential customers.
                </p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <Button className="bg-amber-600 hover:bg-amber-700" asChild>
                <Link to="/pricing">View Plans & Pricing</Link>
              </Button>
              <Button
                variant="outline"
                className="text-amber-700 border-amber-300 hover:bg-amber-100"
                asChild
              >
                <Link to="/pricing#compare">Compare Features</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Globe className="w-5 h-5" />
                Publishing Platforms
                {isFreeUser && <Crown className="w-4 h-4 text-amber-600" />}
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                {isFreeUser
                  ? 'Upgrade to unlock platform publishing and reach your target audience.'
                  : unlimitedPlatforms
                    ? 'Choose where to publish your ad. Select at least one platform.'
                    : `Choose where to publish your ad. Select at least one platform (max ${maxPlatforms}).`}
              </p>
            </div>
            <Badge variant="outline" className="flex items-center gap-1">
              <CheckCircle className="w-3 h-3" />
              {selectedPlatforms.length}/{unlimitedPlatforms ? '∞' : maxPlatforms} selected
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isFreeUser && (
            <div className="text-center py-8 border-2 border-dashed border-amber-200 rounded-lg bg-amber-50/50">
              <Crown className="w-12 h-12 text-amber-600 mx-auto mb-3" />
              <h3 className="font-medium text-amber-900 mb-2">Premium Feature</h3>
              <p className="text-sm text-amber-700 mb-4">
                Platform publishing is available with paid plans starting at $9.99/month
              </p>
              <Button className="bg-amber-600 hover:bg-amber-700" asChild>
                <Link to="/pricing">Unlock Publishing →</Link>
              </Button>
            </div>
          )}

          <div
            className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${isFreeUser ? 'opacity-40 pointer-events-none' : ''}`}
          >
            {renderPlatformGrid()}
          </div>

          {selectedPlatforms.length > 0 && (
            <div className="space-y-3">
              <Separator />
              <div>
                <h4 className="text-sm font-medium">
                  {requireConnectedAccounts
                    ? 'Default Connected Accounts'
                    : 'Connected Accounts (Optional)'}
                </h4>
                <p className="text-xs text-muted-foreground mt-1">
                  {requireConnectedAccounts
                    ? 'These accounts will be used when this ad is published.'
                    : 'Enterprise publishing can run on platform-managed credentials without personal account connections.'}
                </p>
              </div>

              {defaultConnectionsLoading ? (
                <p className="text-sm text-muted-foreground">Loading connected accounts...</p>
              ) : (
                <div className="space-y-2">
                  {selectedPlatforms.map((platformId) => {
                    const platform =
                      platforms.find((entry) => entry.id === platformId) ??
                      null;
                    const connection = defaultConnections[platformId];
                    const hasDefault = connection?.hasDefault === true;
                    const accountName = hasDefault
                      ? connection?.accountName ?? 'Connected account'
                      : null;

                    return (
                      <div
                        key={`default-connection-${platformId}`}
                        className="rounded-md border p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-medium flex items-center gap-2">
                            {platform && (
                              <PlatformIcon
                                icon={platform.icon}
                                name={platform.name}
                                className="h-4 w-4"
                              />
                            )}
                            <span>{platform?.name ?? platformId}</span>
                          </div>
                          <Link
                            to="/settings/social-connections"
                            className="text-xs text-primary underline"
                          >
                            Manage in Social Connections
                          </Link>
                        </div>

                        {hasDefault ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-muted-foreground">{accountName}</span>
                            {showBillingStatus && (
                              <Badge className={getBillingBadgeClassName(connection.billingStatus)}>
                                {getBillingLabel(connection.billingStatus)}
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-amber-700">
                            {requireConnectedAccounts
                              ? 'No default account connected for this platform.'
                              : 'No connected account selected. Platform-managed credentials will be used.'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {selectedPlatforms.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Publishing Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div>
                <span className="text-sm font-medium">Selected Platforms: </span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {selectedPlatforms.map((platformId) => {
                    const platform =
                      platforms.find((p) => p.id === platformId);
                    return platform ? (
                      <Badge
                        key={platformId}
                        variant="secondary"
                        className="text-xs inline-flex items-center gap-1"
                      >
                        <PlatformIcon icon={platform.icon} name={platform.name} className="h-3.5 w-3.5" />
                        <span>{platform.name}</span>
                      </Badge>
                    ) : null;
                  })}
                </div>
              </div>

              <Separator />

              <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Estimated Reach:<InfoTip term="estimatedReach" /></span>
                  <p className="font-medium">
                    {selectedPlatforms
                      .reduce((total, platformId) => {
                        const platform =
                          platforms.find((p) => p.id === platformId);
                        const reach = platform?.reach.replace(/[^\d.]/g, '') || '0';
                        return total + parseFloat(reach);
                      }, 0)
                      .toFixed(1)}
                    B+ users
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
