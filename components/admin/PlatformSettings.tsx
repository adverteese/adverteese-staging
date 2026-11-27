// @ts-nocheck
import { InfoTip } from '@/components/ui/info-tip';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  Instagram,
  Facebook,
  Youtube,
  Globe,
  Save,
  TestTube,
  AlertCircle,
  CheckCircle,
  Settings,
  Key,
  Loader2,
} from 'lucide-react';
import { Tiktok } from '@/components/ui/Tiktok';
import { useSearchParams } from '@/lib/navigation';

interface PlatformConfig {
  platform: string;
  enabled: boolean;
  api_key?: string;
  api_secret?: string;
  app_id?: string;
  access_token?: string;
  app_secret?: string;
  secret?: string;
  client_id?: string;
  client_secret?: string;
  developer_token?: string;
  identity_type?: string;
  identity_id?: string;
  identity_authorized_bc_id?: string;
  sandbox_mode: boolean;
  daily_budget_limit: number;
  max_campaigns_per_user: number;
  auto_approve_ads: boolean;
  last_test_at?: string;
  test_status?: 'success' | 'failed' | 'pending';
  error_message?: string;
  refresh_token?: string;
  token_expires_at?: string;
  token_last_refreshed_at?: string;
}

type SettingsUpdatePayload = Partial<PlatformConfig> &
  Record<string, string | number | boolean | undefined>;

type PlatformCredentialField = {
  key: Exclude<keyof PlatformConfig, 'platform'>;
  label: string;
  placeholder?: string;
  type?: 'text' | 'password';
  required?: boolean;
  helperText?: string;
};

type PlatformDetail = {
  name: string;
  icon: typeof Globe;
  description: string;
  credentials: PlatformCredentialField[];
  testEndpoint: string;
};

const platformDetails: Record<string, PlatformDetail> = {
  google_ads: {
    name: 'Google Ads',
    icon: Globe,
    description: 'Google Ads integration for search and display advertising',
    credentials: [
      {
        key: 'developer_token',
        label: 'Developer Token',
        type: 'password',
      },
      {
        key: 'client_id',
        label: 'OAuth Client ID',
        placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.apps.googleusercontent.com',
      },
      {
        key: 'client_secret',
        label: 'OAuth Client Secret',
        type: 'password',
      },
      {
        key: 'access_token',
        label: 'Refresh Token',
        type: 'password',
        helperText: 'Offline refresh token generated during OAuth consent.',
      },
      {
        key: 'api_key',
        label: 'Customer ID',
        placeholder: '123-456-7890',
      },
      {
        key: 'api_secret',
        label: 'Login Customer ID (MCC)',
        placeholder: '123-456-7890',
        required: false,
        helperText: 'Only required when using a manager account to manage child accounts.',
      },
    ],
    testEndpoint: 'google-ads-integration',
  },
  facebook_ads: {
    name: 'Facebook Ads',
    icon: Facebook,
    description: 'Meta advertising across Facebook and Instagram',
    credentials: [
      { key: 'app_id', label: 'App ID', placeholder: '1234567890' },
      { key: 'app_secret', label: 'App Secret', type: 'password' },
      { key: 'access_token', label: 'Access Token', type: 'password' },
    ],
    testEndpoint: 'facebook-ads-integration',
  },
  tiktok_ads: {
    name: 'TikTok Ads',
    icon: Tiktok,
    description: 'TikTok for Business advertising platform',
    credentials: [
      { key: 'api_key', label: 'Advertiser ID', placeholder: '1234567890123456789' },
      { key: 'app_id', label: 'App ID', placeholder: 'aw1a2b3c4d5e' },
      { key: 'secret', label: 'App Secret', type: 'password' },
      { key: 'access_token', label: 'Access Token', type: 'password' },
      {
        key: 'identity_type',
        label: 'Identity Type',
        placeholder: 'BC_AUTH_TT',
        helperText:
          'Fixed by backend to BC_AUTH_TT for linked TikTok ad-delivery identities.',
      },
      {
        key: 'identity_id',
        label: 'Identity ID',
        placeholder: '1234567890123456789',
        helperText:
          'Linked TikTok account identity ID from Business Center. Do not use advertiser ID.',
      },
      {
        key: 'identity_authorized_bc_id',
        label: 'Authorized BC ID',
        placeholder: '7489xxxxxxxxxxxxxxx',
        helperText:
          'Required for BC_AUTH_TT. Use identity_authorized_bc_id from TikTok Identity Get.',
      },
    ],
    testEndpoint: 'tiktok-ads-integration',
  },
  youtube_ads: {
    name: 'YouTube Ads',
    icon: Youtube,
    description: 'YouTube advertising (uses Google Ads API)',
    credentials: [
      { key: 'api_key', label: 'API Key', placeholder: 'AIzaSy...' },
      { key: 'client_id', label: 'OAuth Client ID' },
      { key: 'client_secret', label: 'OAuth Client Secret', type: 'password' },
    ],
    testEndpoint: 'youtube-ads-integration',
  },
};

type ManagedConnectionDetail = {
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
};

const managedConnectionPlatforms: Array<{ platform: string; detail: ManagedConnectionDetail }> = [
  {
    platform: 'google_ads',
    detail: {
      name: 'Google Ads',
      icon: Globe,
      description: 'Connect a managed Google Ads account for enterprise publishing',
    },
  },
  {
    platform: 'youtube_ads',
    detail: {
      name: 'YouTube Ads',
      icon: Youtube,
      description: 'Connect a managed YouTube Ads account (mirrors Google-family credentials)',
    },
  },
  {
    platform: 'facebook_ads',
    detail: {
      name: 'Facebook Ads',
      icon: Facebook,
      description: 'Connect a managed Meta account for Facebook publishing',
    },
  },
  {
    platform: 'instagram_ads',
    detail: {
      name: 'Instagram Ads',
      icon: Instagram,
      description: 'Connect a managed Meta account for Instagram publishing',
    },
  },
  {
    platform: 'tiktok_ads',
    detail: {
      name: 'TikTok Ads',
      icon: Tiktok,
      description: 'Connect a managed TikTok advertiser account',
    },
  },
];

const META_PRIMARY_PLATFORM = 'facebook_ads';
const META_LINKED_PLATFORMS: string[] = [];
const META_ALL_PLATFORMS = [META_PRIMARY_PLATFORM, ...META_LINKED_PLATFORMS];

const resolveMetaTargets = (platform: string) =>
  META_ALL_PLATFORMS.includes(platform) ? META_ALL_PLATFORMS : [platform];

const createDefaultConfig = (platform: string): PlatformConfig => ({
  platform,
  enabled: false,
  api_key: '',
  api_secret: '',
  app_id: '',
  access_token: '',
  app_secret: '',
  secret: '',
  client_id: '',
  client_secret: '',
  developer_token: '',
  identity_type: '',
  identity_id: '',
  identity_authorized_bc_id: '',
  sandbox_mode: true,
  daily_budget_limit: 100,
  max_campaigns_per_user: 5,
  auto_approve_ads: false,
  refresh_token: '',
  token_expires_at: '',
  token_last_refreshed_at: '',
});

export const PlatformSettings: React.FC = () => {
  const [configs, setConfigs] = useState<Record<string, PlatformConfig>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  const fetchPlatformConfigs = useCallback(async () => {
    try {
      // Secrets are masked by the server: the browser never receives the real values.
      const { data: configResponse, error } = await supabase.functions.invoke<{
        success: boolean;
        data?: Array<Record<string, unknown>>;
        error?: string;
      }>('platform-config', { body: { action: 'get' } });

      if (error) throw error;
      if (!configResponse?.success) throw new Error(configResponse?.error || 'Failed to load');
      const dbConfigs = configResponse.data ?? [];

      const findDbConfig = (platform: string) =>
        dbConfigs?.find((config) => config.platform === platform);

      const buildConfigFromDb = (
        platform: string,
        dbConfig?: Record<string, unknown>,
      ): PlatformConfig => {
        const identityId = ((dbConfig?.identity_id as string) || '').trim();
        return {
          platform,
          enabled: Boolean(dbConfig?.enabled),
          api_key: (dbConfig?.api_key as string) || '',
          api_secret: (dbConfig?.api_secret as string) || '',
          app_id: (dbConfig?.app_id as string) || '',
          access_token: (dbConfig?.access_token as string) || '',
          app_secret: (dbConfig?.app_secret as string) || '',
          secret: (dbConfig?.secret as string) || '',
          client_id: (dbConfig?.client_id as string) || '',
          client_secret: (dbConfig?.client_secret as string) || '',
          developer_token: (dbConfig?.developer_token as string) || '',
          identity_type:
            platform === 'tiktok_ads' ? (identityId ? 'BC_AUTH_TT' : '') : (dbConfig?.identity_type as string) || '',
          identity_id: identityId,
          identity_authorized_bc_id:
            ((dbConfig?.identity_authorized_bc_id as string) || '').trim(),
          sandbox_mode: dbConfig?.sandbox_mode !== undefined ? Boolean(dbConfig?.sandbox_mode) : true,
          daily_budget_limit:
            typeof dbConfig?.daily_budget_limit === 'number'
              ? (dbConfig.daily_budget_limit as number)
              : 100,
          max_campaigns_per_user:
            typeof dbConfig?.max_campaigns_per_user === 'number'
              ? (dbConfig.max_campaigns_per_user as number)
              : 5,
          auto_approve_ads: Boolean(dbConfig?.auto_approve_ads),
          last_test_at: (dbConfig?.last_test_at as string) || undefined,
          test_status: (dbConfig?.test_status as 'success' | 'failed' | 'pending') || undefined,
          error_message: (dbConfig?.error_message as string) || undefined,
          refresh_token: (dbConfig?.refresh_token as string) || '',
          token_expires_at: (dbConfig?.token_expires_at as string) || '',
          token_last_refreshed_at: (dbConfig?.token_last_refreshed_at as string) || '',
        };
      };

      // Initialize configs with database data
      const configs: Record<string, PlatformConfig> = {};
      Object.keys(platformDetails).forEach((platform) => {
        if (platform === META_PRIMARY_PLATFORM) {
          const primaryConfig = findDbConfig(META_PRIMARY_PLATFORM);
          const linkedConfigs = META_LINKED_PLATFORMS.map(findDbConfig).filter(
            (config): config is Record<string, unknown> => Boolean(config),
          );
          const sources = [
            primaryConfig,
            ...linkedConfigs,
          ].filter((config): config is Record<string, unknown> => Boolean(config));

          const pickString = (key: string): string =>
            (sources.find((cfg) => typeof cfg?.[key] === 'string' && cfg[key])?.[key] as string) ||
            '';
          const pickBoolean = (key: string, fallback = false): boolean =>
            (sources.find((cfg) => typeof cfg?.[key] === 'boolean')?.[key] as boolean | undefined) ??
            fallback;
          const pickNumber = (key: string, fallback: number): number =>
            (sources.find((cfg) => typeof cfg?.[key] === 'number')?.[key] as number | undefined) ??
            fallback;

          const sortedByTestDate = sources
            .slice()
            .sort((a, b) => {
              const aTime =
                typeof a?.last_test_at === 'string' ? new Date(a.last_test_at).getTime() : 0;
              const bTime =
                typeof b?.last_test_at === 'string' ? new Date(b.last_test_at).getTime() : 0;
              return bTime - aTime;
            });

          const latestTestSource =
            sortedByTestDate[0] ??
            (primaryConfig as Record<string, unknown> | undefined) ??
            linkedConfigs[0];

          configs[platform] = {
            platform,
            enabled: sources.some((cfg) => Boolean(cfg?.enabled)),
            api_key: pickString('api_key'),
            api_secret: pickString('api_secret'),
            app_id: pickString('app_id'),
            access_token: pickString('access_token'),
            app_secret: pickString('app_secret'),
            secret: pickString('secret'),
            client_id: pickString('client_id'),
            client_secret: pickString('client_secret'),
            developer_token: pickString('developer_token'),
            sandbox_mode: pickBoolean('sandbox_mode', true),
            daily_budget_limit: pickNumber('daily_budget_limit', 100),
            max_campaigns_per_user: pickNumber('max_campaigns_per_user', 5),
            auto_approve_ads: sources.some((cfg) => Boolean(cfg?.auto_approve_ads)),
            last_test_at:
              (latestTestSource?.last_test_at as string | undefined) || undefined,
            test_status:
              (latestTestSource?.test_status as 'success' | 'failed' | 'pending') || undefined,
            error_message: (latestTestSource?.error_message as string) || undefined,
          };
        } else {
          const dbConfig = findDbConfig(platform);
          configs[platform] = buildConfigFromDb(platform, dbConfig);
        }
      });

      // Preserve linked platform configs for backend sync
      META_LINKED_PLATFORMS.forEach((platform) => {
        const dbConfig = findDbConfig(platform);
        configs[platform] = buildConfigFromDb(
          platform,
          dbConfig ?? (configs[META_PRIMARY_PLATFORM] as unknown as Record<string, unknown>),
        );
      });
      // Keep instagram row available for managed account connection status.
      const instagramDbConfig = findDbConfig('instagram_ads');
      configs.instagram_ads = buildConfigFromDb('instagram_ads', instagramDbConfig);

      setConfigs(configs);
    } catch (error: unknown) {
      console.error('Error fetching platform configs:', error as Error);
      toast({
        title: 'Error',
        description: 'Failed to fetch platform configurations',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchPlatformConfigs();
  }, [fetchPlatformConfigs]);

  useEffect(() => {
    const managedConnectStatus = searchParams.get('managedConnect');
    if (!managedConnectStatus) return;

    const platform = searchParams.get('platform') ?? undefined;
    const reason = searchParams.get('reason') ?? undefined;
    if (managedConnectStatus === 'success') {
      if (reason === 'tiktok_identity_incomplete') {
        toast({
          title: 'Connected with warning',
          description:
            'TikTok managed account connected. Set Identity ID and Authorized BC ID before publishing.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Managed account connected',
          description: platform
            ? `${platformDetails[platform as keyof typeof platformDetails]?.name ?? platform} credentials were updated.`
            : 'Managed account credentials were updated.',
        });
      }
      fetchPlatformConfigs();
    } else {
      toast({
        title: 'Managed account connection failed',
        description: reason ? `Unable to connect account: ${reason}` : 'Unable to connect account.',
        variant: 'destructive',
      });
    }

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('managedConnect');
      url.searchParams.delete('platform');
      url.searchParams.delete('reason');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams, toast, fetchPlatformConfigs]);

  const connectManagedPlatform = async (platform: string) => {
    setConnectingPlatform(platform);
    try {
      const { data, error } = await supabase.functions.invoke<{
        success: boolean;
        authUrl?: string;
        error?: string;
      }>('social-connect-init', {
        body: {
          platform,
          target: 'platform_config',
        },
      });

      if (error) throw new Error(error.message || 'Unable to start managed account connection flow');
      if (!data?.success) {
        throw new Error(data?.error || 'Unable to start managed account connection flow');
      }

      if (data.authUrl) {
        window.location.href = data.authUrl;
        return;
      }

      toast({
        title: 'Managed account connected',
        description: 'Managed platform credentials were saved.',
      });
      await fetchPlatformConfigs();
    } catch (error: unknown) {
      toast({
        title: 'Connection failed',
        description: error instanceof Error ? error.message : 'Unable to connect managed account',
        variant: 'destructive',
      });
    } finally {
      setConnectingPlatform(null);
    }
  };

  const hasManagedCredentials = (platform: string): boolean => {
    const config = configs[platform];
    if (!config) return false;

    const hasToken = Boolean(config.access_token?.trim() || config.refresh_token?.trim());
    if (!hasToken) return false;

    if (platform === 'facebook_ads' || platform === 'instagram_ads') {
      return Boolean(config.api_key?.trim() && config.api_secret?.trim());
    }

    return Boolean(config.api_key?.trim());
  };

  const updateConfig = (platform: string, updates: SettingsUpdatePayload) => {
    setConfigs((prev) => {
      const targets = resolveMetaTargets(platform);
      const next = { ...prev };

      const normalizedUpdates: SettingsUpdatePayload = { ...updates };
      if ('identity_type' in normalizedUpdates && typeof normalizedUpdates.identity_type === 'string') {
        normalizedUpdates.identity_type = normalizedUpdates.identity_type
          ? normalizedUpdates.identity_type.toString().toUpperCase()
          : '';
      }
      if ('identity_id' in normalizedUpdates && typeof normalizedUpdates.identity_id === 'string') {
        normalizedUpdates.identity_id = normalizedUpdates.identity_id?.toString().trim();
      }
      if (
        'identity_authorized_bc_id' in normalizedUpdates &&
        typeof normalizedUpdates.identity_authorized_bc_id === 'string'
      ) {
        normalizedUpdates.identity_authorized_bc_id = normalizedUpdates.identity_authorized_bc_id
          ?.toString()
          .trim();
      }

      targets.forEach((target) => {
        const existing = prev[target] ?? createDefaultConfig(target);
        const merged = { ...existing, ...normalizedUpdates };

        if (target === 'tiktok_ads') {
          const normalizedIdentityId = (merged.identity_id || '').toString().trim();
          merged.identity_id = normalizedIdentityId;
          merged.identity_type = normalizedIdentityId ? 'BC_AUTH_TT' : '';
        }

        next[target] = merged;
      });

      return next;
    });
  };

  const saveConfig = async (platform: string) => {
    setSaving(platform);
    try {
      // Get current session for authentication
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error('Authentication required - please log in again');
      }

      const targets = resolveMetaTargets(platform);

      for (const target of targets) {
        const targetConfig =
          configs[target] ?? configs[platform] ?? createDefaultConfig(target);
        if (target === 'tiktok_ads') {
          const advertiserId = (targetConfig.api_key || '').toString().trim();
          const identityId = (targetConfig.identity_id || '').toString().trim();
          const identityAuthorizedBcId = (targetConfig.identity_authorized_bc_id || '')
            .toString()
            .trim();
          if (!identityId) {
            throw new Error(
              'TikTok Identity ID is required. Use the linked TikTok ad-delivery identity ID (not advertiser ID).',
            );
          }
          if (!identityAuthorizedBcId) {
            throw new Error(
              'TikTok Authorized BC ID is required for BC_AUTH_TT identities. Use identity_authorized_bc_id from Identity Get.',
            );
          }
          if (advertiserId && identityId === advertiserId) {
            throw new Error(
              'TikTok Identity ID cannot be the same as Advertiser ID. Keep advertiser ID in account_id only and set identity_id to the linked TikTok account identity.',
            );
          }
        }

        const { data, error } = await supabase.functions.invoke('platform-config', {
          body: {
            action: 'update',
            platform: target,
            config: {
              ...targetConfig,
              identity_type:
                target === 'tiktok_ads' && targetConfig.identity_id ? 'BC_AUTH_TT' : targetConfig.identity_type,
              identity_id:
                target === 'tiktok_ads'
                  ? (targetConfig.identity_id || '').toString().trim()
                  : targetConfig.identity_id,
              identity_authorized_bc_id:
                target === 'tiktok_ads'
                  ? (targetConfig.identity_authorized_bc_id || '').toString().trim()
                  : targetConfig.identity_authorized_bc_id,
              enabled: targetConfig.enabled || false,
              sandbox_mode: targetConfig.sandbox_mode !== false,
            },
          },
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        if (error) throw error;

        if (data?.error) {
          throw new Error(data.error);
        }
      }

      toast({
        title: 'Success',
        description: `${platformDetails[platform as keyof typeof platformDetails].name} configuration saved successfully`,
      });

      // Refresh configs after successful save
      await fetchPlatformConfigs();
    } catch (error: unknown) {
      console.error('Save error:', error as Error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to save configuration',
        variant: 'destructive',
      });
    } finally {
      setSaving(null);
    }
  };

  const testConnection = async (platform: string) => {
    setTesting(platform);
    const targets = resolveMetaTargets(platform);
    targets.forEach((target) => updateConfig(target, { test_status: 'pending' }));

    try {
      // Get current session for authentication
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error('Authentication required - please log in again');
      }

      const invocationPlatform = targets[0];
      const config =
        configs[invocationPlatform] ??
        configs[platform] ??
        createDefaultConfig(invocationPlatform);

      const { data, error } = await supabase.functions.invoke('platform-config', {
        body: {
          action: 'test',
          platform: invocationPlatform,
          config: {
            api_key: config.api_key,
            api_secret: config.api_secret,
            app_id: config.app_id,
            access_token: config.access_token,
            app_secret: config.app_secret,
            secret: config.secret,
            client_id: config.client_id,
            client_secret: config.client_secret,
            developer_token: config.developer_token,
            identity_type: config.identity_type,
            identity_id: config.identity_id,
            identity_authorized_bc_id: config.identity_authorized_bc_id,
            sandbox_mode: config.sandbox_mode,
          },
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) throw error;

      if (data?.error) {
        throw new Error(data.error);
      }

      const testResult = {
        test_status: data.success ? ('success' as const) : ('failed' as const),
        error_message: data.error || undefined,
        last_test_at: new Date().toISOString(),
      };

      targets.forEach((target) => updateConfig(target, testResult));

      // Save test result to database
      await supabase
        .from('platform_configurations')
        .update(testResult)
        .in('platform', targets);

      toast({
        title: data.success ? 'Connection Successful' : 'Connection Failed',
        description:
          data.message ||
          (data.success ? 'Platform connection is working' : 'Failed to connect to platform'),
        variant: data.success ? 'default' : 'destructive',
      });
    } catch (error: unknown) {
      const testResult = {
        test_status: 'failed' as const,
        error_message: error instanceof Error ? error.message : 'Unknown error',
        last_test_at: new Date().toISOString(),
      };

      targets.forEach((target) => updateConfig(target, testResult));

      // Save test result to database
      await supabase
        .from('platform_configurations')
        .update(testResult)
        .in('platform', targets);

      toast({
        title: 'Test Failed',
        description: error instanceof Error ? error.message : 'Failed to test platform connection',
        variant: 'destructive',
      });
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return <div className="space-y-4">Loading platform settings...</div>;
  }

  return (
    <div className="space-y-6">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex">
          <TabsList className="flex flex-wrap w-full overflow-auto gap-2 lg:grid md:auto-cols-fr lg:grid-flow-col lg:overflow-x-auto">
            <TabsTrigger value="overview" className="flex-shrink-0">
              Overview
            </TabsTrigger>
            <TabsTrigger value="account-connections" className="flex-shrink-0">
              Account Connections
            </TabsTrigger>
            {Object.keys(platformDetails).map((platform) => {
              const details = platformDetails[platform as keyof typeof platformDetails];
              return (
                <TabsTrigger key={platform} value={platform} className="flex items-center gap-2">
                  <details.icon className="h-4 w-4" />
                  {details.name}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>

        <TabsContent value="account-connections" className="space-y-4" forceMount>
          <Card>
            <CardHeader>
              <CardTitle>Managed Account Connections<InfoTip term="adminManagedAccounts" /></CardTitle>
              <CardDescription>
                Connect platform-managed ad accounts for enterprise/elite publishing tiers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {managedConnectionPlatforms.map(({ platform, detail }) => {
                  const config = configs[platform];
                  const connected = hasManagedCredentials(platform);
                  const Icon = detail.icon;
                  const accountId = config?.api_key?.trim() || '';
                  const pageId = config?.api_secret?.trim() || '';
                  const isConnecting = connectingPlatform === platform;
                  const missingTikTokIdentity =
                    platform === 'tiktok_ads' &&
                    connected &&
                    (!config?.identity_id?.trim() || !config?.identity_authorized_bc_id?.trim());

                  return (
                    <Card key={`managed-account-${platform}`}>
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Icon className="h-4 w-4" />
                          {detail.name}
                        </CardTitle>
                        <CardDescription>{detail.description}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={connected ? 'default' : 'secondary'}>
                            {connected ? 'Connected' : 'Not connected'}
                          </Badge>
                          <Badge variant={config?.enabled ? 'default' : 'secondary'}>
                            {config?.enabled ? 'Enabled' : 'Disabled'}
                          </Badge>
                        </div>

                        {accountId && (
                          <p className="text-xs text-muted-foreground">
                            Account ID: {accountId}
                          </p>
                        )}
                        {pageId && (platform === 'facebook_ads' || platform === 'instagram_ads') && (
                          <p className="text-xs text-muted-foreground">
                            Page ID: {pageId}
                          </p>
                        )}

                        {missingTikTokIdentity && (
                          <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertDescription>
                              TikTok identity fields are required before publishing. Set Identity ID and
                              Authorized BC ID in TikTok configuration.
                            </AlertDescription>
                          </Alert>
                        )}

                        <Button
                          className="w-full"
                          onClick={() => connectManagedPlatform(platform)}
                          disabled={Boolean(connectingPlatform)}
                        >
                          {isConnecting ? (
                            <>
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                              Connecting...
                            </>
                          ) : connected ? (
                            'Reconnect Account'
                          ) : (
                            'Connect Account'
                          )}
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(platformDetails).map(([platform, details]) => {
              const config = configs[platform];
              const Icon = details.icon;

              return (
                <Card key={platform}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Icon className="h-4 w-4" />
                      {details.name}
                    </CardTitle>
                    <Badge variant={config?.enabled ? 'default' : 'secondary'}>
                      {config?.enabled ? 'Enabled' : 'Disabled'}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm text-muted-foreground">{details.description}</p>

                    <div className="flex items-center justify-between">
                      <span className="text-sm">Status</span>
                      <div className="flex items-center gap-2">
                        {config?.test_status === 'success' && (
                          <CheckCircle className="h-4 w-4 text-success" />
                        )}
                        {config?.test_status === 'failed' && (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        )}
                        <span className="text-sm capitalize">
                          {config?.test_status || 'Not tested'}
                        </span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => setActiveTab(platform)}
                    >
                      <Settings className="h-4 w-4 mr-2" />
                      Configure
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {Object.entries(platformDetails).map(([platform, details]) => {
          const config = configs[platform];
          const Icon = details.icon;

          return (
            <TabsContent key={platform} value={platform} className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Icon className="h-5 w-5" />
                    {details.name} Configuration
                  </CardTitle>
                  <CardDescription>{details.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Enable/Disable */}
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <Label>Enable Platform<InfoTip term="adminEnablePlatform" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Allow users to publish ads to this platform
                      </p>
                    </div>
                    <Switch
                      checked={config?.enabled || false}
                      onCheckedChange={(enabled) => updateConfig(platform, { enabled })}
                    />
                  </div>

                  {/* API Configuration */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Key className="h-4 w-4" />
                      <Label className="text-base font-medium">API Configuration<InfoTip term="adminApiConfig" /></Label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {details.credentials.map(
                        ({ key, label, placeholder, type, required = true, helperText }) => {
                          const inputType =
                            type ??
                            (key.includes('secret') || key.includes('token') ? 'password' : 'text');
                          const isTikTokIdentityTypeField =
                            platform === 'tiktok_ads' && key === 'identity_type';
                          const fieldValue = isTikTokIdentityTypeField
                            ? (config?.identity_id ? 'BC_AUTH_TT' : '')
                            : (config?.[key] as string) || '';

                          return (
                            <div key={key} className="space-y-2">
                              <Label htmlFor={`${platform}-${key}`}>
                                {label}
                                {!required && (
                                  <span className="ml-1 text-xs text-muted-foreground">
                                    (optional)
                                  </span>
                                )}
                              </Label>
                              <Input
                                id={`${platform}-${key}`}
                                type={inputType}
                                value={fieldValue}
                                onChange={(e) =>
                                  updateConfig(platform, {
                                    [key]: e.target.value,
                                  })
                                }
                                placeholder={placeholder || `Enter ${label.toLowerCase()}`}
                                disabled={isTikTokIdentityTypeField}
                              />
                              {helperText && (
                                <p className="text-xs text-muted-foreground">{helperText}</p>
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  </div>

                  {/* Platform Settings */}
                  <div className="space-y-4">
                    <Label className="text-base font-medium">Platform Settings</Label>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor={`${platform}-budget`}>Daily Budget Limit ($)<InfoTip term="adminDailyBudgetLimit" /></Label>
                        <Input
                          id={`${platform}-budget`}
                          type="number"
                          value={config?.daily_budget_limit || 100}
                          onChange={(e) =>
                            updateConfig(platform, {
                              daily_budget_limit: parseInt(e.target.value),
                            })
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor={`${platform}-campaigns`}>Max Campaigns per User<InfoTip term="adminMaxCampaigns" /></Label>
                        <Input
                          id={`${platform}-campaigns`}
                          type="number"
                          value={config?.max_campaigns_per_user || 5}
                          onChange={(e) =>
                            updateConfig(platform, {
                              max_campaigns_per_user: parseInt(e.target.value),
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <Label>Sandbox Mode<InfoTip term="adminSandbox" /></Label>
                        <p className="text-sm text-muted-foreground">
                          Use sandbox/test environment for this platform
                        </p>
                      </div>
                      <Switch
                        checked={config?.sandbox_mode || false}
                        onCheckedChange={(sandbox_mode) => updateConfig(platform, { sandbox_mode })}
                      />
                    </div>

                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <Label>Auto-approve Ads<InfoTip term="adminAutoApprove" /></Label>
                        <p className="text-sm text-muted-foreground">
                          Automatically approve ads for this platform
                        </p>
                      </div>
                      <Switch
                        checked={config?.auto_approve_ads || false}
                        onCheckedChange={(auto_approve_ads) =>
                          updateConfig(platform, { auto_approve_ads })
                        }
                      />
                    </div>
                  </div>

                  {/* Test Status */}
                  {config?.test_status && (
                    <Alert variant={config.test_status === 'success' ? 'default' : 'destructive'}>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>
                        Last test:{' '}
                        {config.test_status === 'success'
                          ? 'Connection successful'
                          : 'Connection failed'}
                        {config.error_message && ` - ${config.error_message}`}
                        {config.last_test_at && (
                          <span className="block text-xs mt-1">
                            Tested: {new Date(config.last_test_at).toLocaleString()}
                          </span>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  {/* Actions */}
                  <div className="flex flex-col gap-2 pt-4 sm:flex-row sm:gap-3">
                    <Button
                      onClick={() => saveConfig(platform)}
                      disabled={saving === platform}
                      className="w-full sm:w-auto"
                    >
                      <Save className="h-4 w-4 mr-2" />
                      {saving === platform ? 'Saving...' : 'Save Configuration'}
                    </Button>

                    <Button
                      variant="outline"
                      onClick={() => testConnection(platform)}
                      disabled={testing === platform || !config?.enabled}
                      className="w-full sm:w-auto"
                    >
                      <TestTube className="h-4 w-4 mr-2" />
                      {testing === platform ? 'Testing...' : 'Test Connection'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
};
