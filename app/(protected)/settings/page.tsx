'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { TwoFactorSetup } from '@/components/auth/TwoFactorSetup';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { AlertTriangle, Bell, CheckCircle2, Download, Eye, Loader2, Monitor, Save } from 'lucide-react';
import { useSocialConnections } from '@/hooks/useSocialConnections';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import { PUBLISHING_PLATFORMS } from '@/constants/platforms';
import { Badge } from '@/components/ui/badge';
import { resolveSocialConnectionsAccess } from '@/utils/socialConnectionsAccess';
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
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import { Link } from '@/lib/navigation';
import { PlatformIcon } from '@/components/platforms/PlatformIcon';
import type { AppProtectedSettingsPageUserPreferences as UserPreferences, AppProtectedSettingsPageExportResponse as ExportResponse, AppProtectedSettingsPageExportStatus as ExportStatus } from '@/types/pages/protected-settings';


const exportStatusConfig: Record<ExportStatus, { title: string; description: string }> = {
  idle: { title: '', description: '' },
  preparing: {
    title: 'Preparing export',
    description: 'Collecting your campaigns, creatives, and analytics data...',
  },
  packaging: {
    title: 'Packaging files',
    description: 'Encrypting and compressing your archive for download.',
  },
  complete: {
    title: 'Export ready',
    description: 'All data has been downloaded to your device.',
  },
  error: {
    title: 'Export failed',
    description: 'There was an issue creating your export. Please try again.',
  },
};

const Settings = () => {
  const { toast } = useToast();
  const { user, userProfile } = useAuth();
  const { subscriptionStatus } = useSubscriptionStatus();
  const navigate = useNavigate();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive || isAdmin,
  });
  const socialConnectionsAccess = resolveSocialConnectionsAccess(publishingBillingMode);
  const [loading, setLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const exportResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);
  const [disconnectingPlatform, setDisconnectingPlatform] = useState<string | null>(null);
  const [deleteConnectionTarget, setDeleteConnectionTarget] = useState<{
    connectionId: string;
    platform: PlatformKey;
    name: string;
  } | null>(null);
  const {
    loading: socialConnectionsLoading,
    platformGroups,
    getDefaultConnection,
    connect,
    disconnect,
  } = useSocialConnections();
  const [settings, setSettings] = useState<UserPreferences>({
    notifications: {
      email: true,
      push: true,
      marketing: false,
      security: true,
    },
    privacy: {
      profileVisible: true,
      showEmail: false,
      allowMessages: true,
    },
  });

  const clearProgressInterval = () => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  };

  const clearExportResetTimeout = () => {
    if (exportResetTimeoutRef.current) {
      clearTimeout(exportResetTimeoutRef.current);
      exportResetTimeoutRef.current = null;
    }
  };

  const startSimulatedProgress = () => {
    clearProgressInterval();
    setExportProgress(0);
    progressIntervalRef.current = setInterval(() => {
      setExportProgress((prev) => {
        if (prev >= 90) return prev;
        const increment = Math.random() * 8 + 4;
        return Math.min(prev + increment, 90);
      });
    }, 450);
  };

  const scheduleExportReset = () => {
    clearExportResetTimeout();
    exportResetTimeoutRef.current = setTimeout(() => {
      setExportStatus('idle');
      setExportProgress(0);
    }, 2400);
  };

  useEffect(() => {
    const loadSettings = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('user_preferences')
          .select('notifications, privacy')
          .eq('user_id', user.id)
          .maybeSingle();

        if (error) throw error;

        setSettings({
          notifications: {
            email: data?.notifications?.email ?? true,
            push: data?.notifications?.push ?? true,
            marketing: data?.notifications?.marketing ?? false,
            security: data?.notifications?.security ?? true,
          },
          privacy: {
            profileVisible: data?.privacy?.profileVisible ?? true,
            showEmail: data?.privacy?.showEmail ?? false,
            allowMessages: data?.privacy?.allowMessages ?? true,
          },
        });
      } catch (error) {
        console.error('Error loading settings:', error);
        toast({
          title: 'Error',
          description: 'Failed to load settings. Please try again.',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, [user, toast]);

  useEffect(() => {
    return () => {
      clearProgressInterval();
      clearExportResetTimeout();
    };
  }, []);

  const handleSaveSettings = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { error } = await supabase.from('user_preferences').upsert({
        user_id: user.id,
        notifications: settings.notifications,
        privacy: settings.privacy,
      });

      if (error) throw error;

      toast({
        title: 'Settings saved',
        description: 'Your preferences have been updated successfully.',
      });
    } catch (error) {
      console.error('Error saving settings:', error);
      toast({
        title: 'Error',
        description: 'Failed to save settings. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const updateSetting = <
    K extends 'notifications' | 'privacy',
    T extends keyof UserPreferences[K],
  >(
    category: K,
    key: T,
    value: UserPreferences[K][T],
  ) => {
    setSettings((prev) => ({
      ...prev,
      [category]: {
        ...prev[category],
        [key]: value,
      },
    }));
  };

  const handleExportData = async () => {
    setExportLoading(true);
    setExportStatus('preparing');
    startSimulatedProgress();
    try {
      const { data, error } = await (supabase.functions.invoke as any)('export-user-data', {
        responseType: 'arraybuffer',
      }) as { data: ExportResponse; error: unknown };
      if (error) throw error;

      setExportStatus('packaging');
      setExportProgress((prev) => (prev < 92 ? 92 : prev));

      const blob = new Blob([data], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'data-export.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setExportStatus('complete');
      setExportProgress(100);

      toast({
        title: 'Export complete',
        description: 'Your data has been downloaded.',
      });
    } catch (error) {
      console.error('Error exporting data:', error);
      setExportStatus('error');
      setExportProgress((prev) => (prev > 15 ? prev : 15));
      toast({
        title: 'Error',
        description: 'Failed to export data. Please try again.',
        variant: 'destructive',
      });
    } finally {
      clearProgressInterval();
      setExportLoading(false);
      scheduleExportReset();
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      const { error } = await supabase.functions.invoke('delete-account');
      if (error) throw error;

      toast({
        title: 'Account deleted',
        description: 'Your account has been removed.',
      });

      await supabase.auth.signOut();
      navigate('/');
    } catch (error) {
      console.error('Error deleting account:', error);
      toast({
        title: 'Error',
        description: 'Failed to delete account. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setDeleteLoading(false);
      setDeleteAccountModalOpen(false);
    }
  };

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

  const handleConnectPlatform = async (platform: PlatformKey) => {
    setConnectingPlatform(platform);
    const result = await connect(platform);
    setConnectingPlatform(null);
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
      description: 'Social account connected successfully.',
    });
  };

  const handleDisconnectPlatform = async (connectionId: string, platform: PlatformKey) => {
    setDisconnectingPlatform(platform);
    const result = await disconnect(connectionId);
    setDisconnectingPlatform(null);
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
      description: 'Social account removed.',
    });
  };

  const handleConfirmDeleteConnection = async () => {
    if (!deleteConnectionTarget) return;
    await handleDisconnectPlatform(deleteConnectionTarget.connectionId, deleteConnectionTarget.platform);
    setDeleteConnectionTarget(null);
  };

  return (
    <DashboardLayout
      title="Settings"
      subtitle="Manage your account preferences and privacy settings"
      actions={
        <Button onClick={handleSaveSettings} disabled={loading}>
          <Save className="w-4 h-4 mr-2" />
          {loading ? 'Saving...' : 'Save Changes'}
        </Button>
      }
    >
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Appearance */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Monitor className="w-5 h-5" />
              <span>Appearance</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Theme</Label>
                <p className="text-sm text-muted-foreground">
                  Choose your preferred theme or sync with your system
                </p>
              </div>
              <ThemeToggle />
            </div>
          </CardContent>
        </Card>

        {/* Notifications */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Bell className="w-5 h-5" />
              <span>Notifications</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Email Notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Receive notifications about your ads and account activity
                </p>
              </div>
              <Switch
                checked={settings.notifications.email}
                onCheckedChange={(checked) => updateSetting('notifications', 'email', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Push Notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Get real-time updates on your browser
                </p>
              </div>
              <Switch
                checked={settings.notifications.push}
                onCheckedChange={(checked) => updateSetting('notifications', 'push', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Marketing Communications</Label>
                <p className="text-sm text-muted-foreground">
                  Receive updates about new features and promotions
                </p>
              </div>
              <Switch
                checked={settings.notifications.marketing}
                onCheckedChange={(checked) => updateSetting('notifications', 'marketing', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Security Alerts<InfoTip term="securityAlerts" /></Label>
                <p className="text-sm text-muted-foreground">
                  Important notifications about your account security
                </p>
              </div>
              <Switch
                checked={settings.notifications.security}
                onCheckedChange={(checked) => updateSetting('notifications', 'security', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Security */}
        <TwoFactorSetup />

        {socialConnectionsAccess.showInSettings ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <CardTitle>Social Connections<InfoTip term="socialConnections" /></CardTitle>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/settings/social-connections">Manage all accounts</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {socialConnectionsLoading ? (
                <p className="text-sm text-muted-foreground">Loading account connection status…</p>
              ) : (
                PUBLISHING_PLATFORMS.map((platform) => {
                  const group = platformGroups.find((item) => item.platform === platform.id);
                  const connection = getDefaultConnection(platform.id);
                  const status = connection?.status ?? 'not_connected';
                  const isConnected = status === 'connected';
                  const isBusy =
                    connectingPlatform === platform.id || disconnectingPlatform === platform.id;

                  return (
                    <div key={platform.id} className="rounded-lg border p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <PlatformIcon icon={platform.icon} name={platform.name} className="h-5 w-5" />
                            <span className="font-medium">{platform.name}</span>
                            <Badge className={getStatusBadgeClassName(status)}>{getStatusLabel(status)}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">{platform.description}</p>
                          {connection?.lastError && (
                            <p className="text-xs text-destructive mt-1">{connection.lastError}</p>
                          )}
                          {connection?.lastValidatedAt && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Last verified: {new Date(connection.lastValidatedAt).toLocaleString()}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground mt-1">
                            {group?.accounts?.length ?? 0} account
                            {(group?.accounts?.length ?? 0) === 1 ? '' : 's'}
                          </p>
                          {(connection?.accountFullName || connection?.accountName) && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Default: {connection?.accountFullName ?? connection?.accountName}
                            </p>
                          )}
                        </div>
                        <Button
                          variant={isConnected ? 'outline' : 'default'}
                          onClick={() =>
                            isConnected
                              ? connection?.id
                                ? setDeleteConnectionTarget({
                                    connectionId: connection.id,
                                    platform: platform.id,
                                    name:
                                      connection.accountFullName ??
                                      connection.accountName ??
                                      connection.accountId ??
                                      `${platform.name} account`,
                                  })
                                : undefined
                              : handleConnectPlatform(platform.id)
                          }
                          disabled={isBusy}
                        >
                          {isBusy ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Working…
                            </>
                          ) : isConnected ? (
                            'Delete account'
                          ) : (
                            'Connect'
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Social Connections<InfoTip term="socialConnections" /></CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Enterprise publishing is active. Adverteese platform credentials are used for
                publishing, so personal social account connections are not required.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Privacy */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Eye className="w-5 h-5" />
              <span>Privacy & Visibility</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Public Profile<InfoTip term="publicProfile" /></Label>
                <p className="text-sm text-muted-foreground">
                  Make your profile visible to other users
                </p>
              </div>
              <Switch
                checked={settings.privacy.profileVisible}
                onCheckedChange={(checked) => updateSetting('privacy', 'profileVisible', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Show Email Address<InfoTip term="showEmail" /></Label>
                <p className="text-sm text-muted-foreground">
                  Display your email on your public profile
                </p>
              </div>
              <Switch
                checked={settings.privacy.showEmail}
                onCheckedChange={(checked) => updateSetting('privacy', 'showEmail', checked)}
              />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium">Allow Direct Messages<InfoTip term="directMessages" /></Label>
                <p className="text-sm text-muted-foreground">Let other users send you messages</p>
              </div>
              <Switch
                checked={settings.privacy.allowMessages}
                onCheckedChange={(checked) => updateSetting('privacy', 'allowMessages', checked)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Data & Export */}
        <Card>
          <CardHeader>
            <CardTitle>Data & Export</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label className="text-base font-medium">Export Your Data</Label>
                  <p className="text-sm text-muted-foreground">
                    Download a secure copy of everything linked to your account
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={handleExportData}
                  disabled={exportLoading}
                  className="w-full sm:w-auto"
                >
                  {exportLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Exporting
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 mr-2" />
                      Export Data
                    </>
                  )}
                </Button>
              </div>
              {exportStatus !== 'idle' && (
                <div className="space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-4 transition-colors">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className={`rounded-full p-2 ${
                          exportStatus === 'error'
                            ? 'bg-destructive/10 text-destructive'
                            : exportStatus === 'complete'
                              ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300'
                              : 'bg-primary/10 text-primary'
                        }`}
                      >
                        {exportStatus === 'error' ? (
                          <AlertTriangle className="w-5 h-5" />
                        ) : exportStatus === 'complete' ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold">{exportStatusConfig[exportStatus].title}</p>
                        <p className="text-xs text-muted-foreground">
                          {exportStatusConfig[exportStatus].description}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold sm:text-base">{Math.round(exportProgress)}%</span>
                  </div>
                  <Progress value={exportProgress} className="h-2" />
                </div>
              )}
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-medium text-destructive">Delete Account</Label>
                <p className="text-sm text-muted-foreground">
                  Permanently delete your account and all data
                </p>
              </div>
              <Button
                variant="destructive"
                onClick={() => setDeleteAccountModalOpen(true)}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Deleting...' : 'Delete Account'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <AlertDialog
        open={deleteConnectionTarget !== null}
        onOpenChange={(open) => !open && setDeleteConnectionTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete connected account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove{' '}
              <span className="font-medium text-foreground">
                {deleteConnectionTarget?.name ?? 'this account'}
              </span>{' '}
              from your social connections. You can reconnect it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(disconnectingPlatform)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleConfirmDeleteConnection()}
              disabled={Boolean(disconnectingPlatform)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {disconnectingPlatform ? 'Deleting...' : 'Delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteAccountModalOpen} onOpenChange={setDeleteAccountModalOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This action is permanent and removes your account data, campaigns, and settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleDeleteAccount()}
              disabled={deleteLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteLoading ? 'Deleting...' : 'Delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
};

export default Settings;

