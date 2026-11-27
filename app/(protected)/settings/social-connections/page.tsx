'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Link } from '@/lib/navigation';
import { useSearchParams } from '@/lib/navigation';
import { useNavigate } from '@/lib/navigation';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { useSocialConnections } from '@/hooks/useSocialConnections';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import { PUBLISHING_PLATFORMS } from '@/constants/platforms';
import { PlatformIcon } from '@/components/platforms/PlatformIcon';
import { resolveSocialConnectionsAccess } from '@/utils/socialConnectionsAccess';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import { Loader2 } from 'lucide-react';

const getStatusBadgeClassName = (status: string) => {
  switch (status) {
    case 'connected':
      return 'bg-emerald-100 text-emerald-800';
    case 'expired':
    case 'error':
      return 'bg-red-100 text-red-800';
    case 'revoked':
    case 'not_connected':
    default:
      return 'bg-slate-100 text-slate-800';
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'expired':
      return 'Expired';
    case 'error':
      return 'Error';
    case 'revoked':
      return 'Disconnected';
    case 'not_connected':
    default:
      return 'Not connected';
  }
};

const getBillingBadgeClassName = (status: string) => {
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

const getBillingLabel = (status: string) => {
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

const SocialConnectionsPage = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { userProfile } = useAuth();
  const { subscriptionStatus } = useSubscriptionStatus();
  const [searchParams] = useSearchParams();
  const { loading, platformGroups, connect, disconnect, setDefault, rename, refreshBilling } =
    useSocialConnections();
  const redirectingRef = useRef(false);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive || isAdmin,
  });
  const socialConnectionsAccess = resolveSocialConnectionsAccess(publishingBillingMode);

  const [busyPlatform, setBusyPlatform] = useState<PlatformKey | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabels, setDraftLabels] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (!socialConnectionsAccess.allowRouteAccess && !redirectingRef.current) {
      redirectingRef.current = true;
      toast({
        title: 'Enterprise publishing active',
        description:
          'Social Connections is hidden for your plan because platform-managed credentials are used.',
      });
      navigate('/settings', { replace: true });
    }
  }, [navigate, socialConnectionsAccess.allowRouteAccess, toast]);

  useEffect(() => {
    const socialConnectStatus = searchParams.get('socialConnect');
    if (!socialConnectStatus) return;

    if (socialConnectStatus === 'success') {
      toast({
        title: 'Connection successful',
        description: 'Your social account was connected.',
      });
    } else {
      const reason = searchParams.get('reason');
      toast({
        title: 'Connection failed',
        description: reason ? `Unable to connect account: ${reason}` : 'Unable to connect account.',
        variant: 'destructive',
      });
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('socialConnect');
      url.searchParams.delete('platform');
      url.searchParams.delete('reason');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams, toast]);

  if (!socialConnectionsAccess.allowRouteAccess) {
    return null;
  }

  const groups = useMemo(
    () =>
      PUBLISHING_PLATFORMS.map((platform) => ({
        platform,
        group: platformGroups.find((g) => g.platform === platform.id),
      })),
    [platformGroups],
  );

  const handleConnect = async (platform: PlatformKey, setAsDefault: boolean) => {
    setBusyPlatform(platform);
    const result = await connect(platform, { setAsDefault });
    setBusyPlatform(null);
    if (!result.success) {
      toast({
        title: 'Connection failed',
        description: result.error ?? 'Unable to start connection flow.',
        variant: 'destructive',
      });
      return;
    }
    if (result.redirectUrl) {
      window.location.href = result.redirectUrl;
      return;
    }
    toast({
      title: 'Connected',
      description: 'Account connected successfully.',
    });
  };

  const handleDisconnect = async (connectionId: string) => {
    setDisconnectingId(connectionId);
    const result = await disconnect(connectionId);
    setDisconnectingId(null);
    if (!result.success) {
      toast({
        title: 'Delete failed',
        description: result.error ?? 'Unable to delete account.',
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: 'Account deleted',
      description: 'Connected account removed.',
    });
  };

  const handleOpenDeleteModal = (connectionId: string, name: string) => {
    setDeleteTarget({ id: connectionId, name });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await handleDisconnect(deleteTarget.id);
    setDeleteTarget(null);
  };

  const handleSetDefault = async (connectionId: string) => {
    setDefaultingId(connectionId);
    const result = await setDefault(connectionId);
    setDefaultingId(null);
    if (!result.success) {
      toast({
        title: 'Update failed',
        description: result.error ?? 'Unable to set default account.',
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: 'Default updated',
      description: 'Default account updated for this platform.',
    });
  };

  const handleRename = async (connectionId: string) => {
    const nextName = draftLabels[connectionId]?.trim();
    if (!nextName) {
      toast({
        title: 'Label required',
        description: 'Enter a label before saving.',
        variant: 'destructive',
      });
      return;
    }
    const result = await rename(connectionId, nextName);
    if (!result.success) {
      toast({
        title: 'Rename failed',
        description: result.error ?? 'Unable to rename account.',
        variant: 'destructive',
      });
      return;
    }
    setEditingId(null);
    toast({
      title: 'Label updated',
      description: 'Account label has been updated.',
    });
  };

  const handleVerifyBilling = async (platform: PlatformKey, connectionId: string) => {
    setVerifyingId(connectionId);
    const result = await refreshBilling(platform, connectionId);
    setVerifyingId(null);
    if (!result.success) {
      toast({
        title: 'Verification failed',
        description: result.error ?? 'Unable to verify billing for this account.',
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: 'Billing check complete',
      description:
        result.billingStatus === 'verified'
          ? 'This account is ready to pay platform ad spend.'
          : result.billingMessage ?? 'Billing is not verified yet for this account.',
    });
  };

  return (
    <DashboardLayout
      title="Social Connections"
      subtitle="Manage connected ad-platform accounts and set defaults for publishing."
      actions={
        <Button variant="outline" asChild>
          <Link to="/settings">Back to Settings</Link>
        </Button>
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">
        {loading && (
          <Card>
            <CardContent className="pt-6 text-sm text-muted-foreground">
              Loading social accounts...
            </CardContent>
          </Card>
        )}

        {groups.map(({ platform, group }, groupIndex) => {
          const accounts = group?.accounts ?? [];
          const hasConnected = accounts.some((account) => account.status === 'connected');
          const platformKey = `${platform.id}-${groupIndex}`;
          return (
            <Card key={platformKey}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PlatformIcon icon={platform.icon} name={platform.name} className="h-5 w-5" />
                  <span>{platform.name}</span>
                  <Badge
                    className={
                      hasConnected
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-700'
                    }
                  >
                    {hasConnected
                      ? `${accounts.filter((a) => a.status === 'connected').length} connected`
                      : 'No connected accounts'}
                  </Badge>
                </CardTitle>
                <p className="text-sm text-muted-foreground">{platform.description}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                {accounts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No accounts connected yet for this platform.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {accounts.map((account, accountIndex) => {
                      const isDisconnecting = disconnectingId === account.id;
                      const isSettingDefault = defaultingId === account.id;
                      const isEditing = editingId === account.id;
                      const isDefault =
                        group?.defaultConnectionId === account.id && account.status === 'connected';
                      const accountRowKey = `${platform.id}-${account.id ?? account.accountId ?? accountIndex}`;
                      return (
                        <div key={accountRowKey} className="rounded-lg border p-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Badge className={getStatusBadgeClassName(account.status)}>
                                  {getStatusLabel(account.status)}
                                </Badge>
                                <Badge className={getBillingBadgeClassName(account.billingStatus)}>
                                  {getBillingLabel(account.billingStatus)}
                                </Badge>
                                {isDefault && (
                                  <Badge className="bg-blue-100 text-blue-800">Default</Badge>
                                )}
                                {account.displayAccountId && (
                                  <span className="text-xs text-muted-foreground">
                                    {platform.id === 'instagram_ads' ? 'IG ID' : 'ID'}:{' '}
                                    {account.displayAccountId}
                                  </span>
                                )}
                              </div>
                              {isEditing ? (
                                <div className="flex items-center gap-2 mt-2">
                                  <Input
                                    value={draftLabels[account.id] ?? account.accountName ?? ''}
                                    onChange={(event) =>
                                      setDraftLabels((prev) => ({
                                        ...prev,
                                        [account.id]: event.target.value,
                                      }))
                                    }
                                    className="max-w-sm"
                                  />
                                  <Button size="sm" onClick={() => void handleRename(account.id)}>
                                    Save
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setEditingId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-3 mt-1">
                                  <Avatar className="h-8 w-8">
                                    <AvatarImage
                                      src={account.accountAvatarUrl ?? undefined}
                                      alt={account.accountFullName ?? account.accountName ?? 'Account'}
                                    />
                                    <AvatarFallback>
                                      {(account.accountFullName ?? account.accountName ?? 'A')
                                        .charAt(0)
                                        .toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <p className="font-medium leading-tight">
                                      {account.accountFullName ?? account.accountName ?? 'Unnamed account'}
                                    </p>
                                    {account.accountName &&
                                      account.accountFullName &&
                                      account.accountName !== account.accountFullName && (
                                        <p className="text-xs text-muted-foreground leading-tight">
                                          {account.accountName}
                                        </p>
                                      )}
                                  </div>
                                </div>
                              )}
                              {account.lastValidatedAt && (
                                <p className="text-xs text-muted-foreground">
                                  Last verified:{' '}
                                  {new Date(account.lastValidatedAt).toLocaleString()}
                                </p>
                              )}
                              {account.lastError && (
                                <p className="text-xs text-destructive">{account.lastError}</p>
                              )}
                              {account.billingMessage && (
                                <p className="text-xs text-muted-foreground">{account.billingMessage}</p>
                              )}
                              {typeof account.accessibleAccountsCount === 'number' && (
                                <p className="text-xs text-muted-foreground">
                                  Accessible accounts verified: {account.accessibleAccountsCount}
                                </p>
                              )}
                              {account.lastVerifiedScopeSet.length > 0 && (
                                <p className="text-xs text-muted-foreground">
                                  Verified scopes: {account.lastVerifiedScopeSet.join(', ')}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              {!isDefault && account.status === 'connected' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleSetDefault(account.id)}
                                  disabled={isSettingDefault}
                                >
                                  {isSettingDefault ? (
                                    <>
                                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                      Updating...
                                    </>
                                  ) : (
                                    'Set default'
                                  )}
                                </Button>
                              )}
                              {!isEditing && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setEditingId(account.id)}
                                >
                                  Rename
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleVerifyBilling(platform.id, account.id)}
                                disabled={verifyingId === account.id}
                              >
                                {verifyingId === account.id ? (
                                  <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Verifying...
                                  </>
                                ) : (
                                  'Verify billing'
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleOpenDeleteModal(
                                    account.id,
                                    account.accountFullName ??
                                      account.accountName ??
                                      account.accountId ??
                                      'this account',
                                  )
                                }
                                disabled={isDisconnecting}
                              >
                                {isDisconnecting ? (
                                  <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Deleting...
                                  </>
                                ) : (
                                  'Delete account'
                                )}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  <Button
                    onClick={() => void handleConnect(platform.id, !hasConnected)}
                    disabled={busyPlatform === platform.id}
                  >
                    {busyPlatform === platform.id ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Connecting...
                      </>
                    ) : (
                      'Connect another account'
                    )}
                  </Button>
                  {!hasConnected && (
                    <p className="text-xs text-muted-foreground">
                      The first connected account for a platform becomes the default.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete connected account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove{' '}
              <span className="font-medium text-foreground">{deleteTarget?.name ?? 'this account'}</span>{' '}
              from your social connections. You can reconnect it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(disconnectingId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleConfirmDelete()}
              disabled={Boolean(disconnectingId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {disconnectingId ? 'Deleting...' : 'Delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
};

export default SocialConnectionsPage;
