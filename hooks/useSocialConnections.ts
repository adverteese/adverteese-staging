import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import { ALL_PLATFORM_IDS } from '@/constants/platforms';

export type PlatformConnectionStatus = 'connected' | 'expired' | 'error' | 'revoked' | 'not_connected';
export type PlatformBillingStatus = 'verified' | 'unverified' | 'unknown' | 'error';

export interface UserPlatformConnection {
  id: string;
  platform: PlatformKey;
  status: PlatformConnectionStatus;
  isDefault: boolean;
  accountId: string | null;
  providerAccountId: string | null;
  pageId: string | null;
  instagramActorId: string | null;
  displayAccountId: string | null;
  accountName: string | null;
  accountFullName: string | null;
  accountAvatarUrl: string | null;
  lastValidatedAt: string | null;
  lastError: string | null;
  billingStatus: PlatformBillingStatus;
  billingCheckedAt: string | null;
  billingMessage: string | null;
  billingEvidence: Record<string, unknown> | null;
  authCapabilities: Record<string, unknown> | null;
  accessibleAccountsCount: number | null;
  lastVerifiedScopeSet: string[];
}

export interface PlatformConnectionGroup {
  platform: PlatformKey;
  accounts: UserPlatformConnection[];
  defaultConnectionId: string | null;
}

interface SocialConnectionStatusResponse {
  success: boolean;
  connections?: Array<{
    id: string;
    platform: PlatformKey;
    status: Exclude<PlatformConnectionStatus, 'not_connected'>;
    isDefault?: boolean;
    accountId?: string | null;
    providerAccountId?: string | null;
    pageId?: string | null;
    instagramActorId?: string | null;
    accountName?: string | null;
    accountFullName?: string | null;
    accountAvatarUrl?: string | null;
    lastValidatedAt?: string | null;
    lastError?: string | null;
    billingStatus?: PlatformBillingStatus | null;
    billingCheckedAt?: string | null;
    billingMessage?: string | null;
    billingEvidence?: Record<string, unknown> | null;
    authCapabilities?: Record<string, unknown> | null;
    accessibleAccountsCount?: number | null;
    lastVerifiedScopeSet?: string[] | null;
  }>;
  platformGroups?: Array<{
    platform: PlatformKey;
    defaultConnectionId?: string | null;
    accounts?: Array<{
      id: string;
      status: Exclude<PlatformConnectionStatus, 'not_connected'>;
      isDefault?: boolean;
      accountId?: string | null;
      providerAccountId?: string | null;
      pageId?: string | null;
      instagramActorId?: string | null;
      accountName?: string | null;
      accountFullName?: string | null;
      accountAvatarUrl?: string | null;
      lastValidatedAt?: string | null;
      lastError?: string | null;
      billingStatus?: PlatformBillingStatus | null;
      billingCheckedAt?: string | null;
      billingMessage?: string | null;
      billingEvidence?: Record<string, unknown> | null;
      authCapabilities?: Record<string, unknown> | null;
      accessibleAccountsCount?: number | null;
      lastVerifiedScopeSet?: string[] | null;
    }>;
  }>;
}

interface UseSocialConnectionsResult {
  loading: boolean;
  error: string | null;
  platformGroups: PlatformConnectionGroup[];
  connections: UserPlatformConnection[];
  connectedPlatforms: PlatformKey[];
  hasAnyConnected: boolean;
  isConnected: (platform: PlatformKey) => boolean;
  getDefaultConnection: (platform: PlatformKey) => UserPlatformConnection | null;
  refresh: () => Promise<void>;
  connect: (
    platform: PlatformKey,
    options?: { setAsDefault?: boolean },
  ) => Promise<{ success: boolean; redirectUrl?: string; error?: string }>;
  disconnect: (connectionId: string) => Promise<{ success: boolean; error?: string }>;
  setDefault: (connectionId: string) => Promise<{ success: boolean; error?: string }>;
  rename: (connectionId: string, accountName: string) => Promise<{ success: boolean; error?: string }>;
  refreshBilling: (
    platform: PlatformKey,
    connectionId: string,
  ) => Promise<{
    success: boolean;
    billingStatus?: PlatformBillingStatus;
    billingCheckedAt?: string | null;
    billingMessage?: string | null;
    billingEvidence?: Record<string, unknown> | null;
    error?: string;
  }>;
}

const makeDefaultGroup = (platform: PlatformKey): PlatformConnectionGroup => ({
  platform,
  accounts: [],
  defaultConnectionId: null,
});

const normalizeConnection = (
  platform: PlatformKey,
  entry: {
    id: string;
    status: Exclude<PlatformConnectionStatus, 'not_connected'>;
    isDefault?: boolean;
    accountId?: string | null;
    providerAccountId?: string | null;
    pageId?: string | null;
    instagramActorId?: string | null;
    accountName?: string | null;
    accountFullName?: string | null;
    accountAvatarUrl?: string | null;
    lastValidatedAt?: string | null;
    lastError?: string | null;
    billingStatus?: PlatformBillingStatus | null;
    billingCheckedAt?: string | null;
    billingMessage?: string | null;
    billingEvidence?: Record<string, unknown> | null;
    authCapabilities?: Record<string, unknown> | null;
    accessibleAccountsCount?: number | null;
    lastVerifiedScopeSet?: string[] | null;
  },
): UserPlatformConnection => ({
  id: entry.id,
  platform,
  status: entry.status,
  isDefault: entry.isDefault === true,
  accountId: entry.accountId ?? null,
  providerAccountId: entry.providerAccountId ?? null,
  pageId: entry.pageId ?? null,
  instagramActorId: entry.instagramActorId ?? null,
  displayAccountId:
    platform === 'instagram_ads'
      ? entry.instagramActorId ?? entry.providerAccountId ?? entry.accountId ?? null
      : platform === 'facebook_ads'
      ? entry.pageId ?? entry.providerAccountId ?? entry.accountId ?? null
      : entry.accountId ?? null,
  accountName: entry.accountName ?? null,
  accountFullName: entry.accountFullName ?? null,
  accountAvatarUrl: entry.accountAvatarUrl ?? null,
  lastValidatedAt: entry.lastValidatedAt ?? null,
  lastError: entry.lastError ?? null,
  billingStatus: entry.billingStatus ?? 'unknown',
  billingCheckedAt: entry.billingCheckedAt ?? null,
  billingMessage: entry.billingMessage ?? null,
  billingEvidence: entry.billingEvidence ?? null,
  authCapabilities: entry.authCapabilities ?? null,
  accessibleAccountsCount:
    typeof entry.accessibleAccountsCount === 'number' &&
      Number.isFinite(entry.accessibleAccountsCount)
      ? entry.accessibleAccountsCount
      : null,
  lastVerifiedScopeSet: Array.isArray(entry.lastVerifiedScopeSet)
    ? entry.lastVerifiedScopeSet
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter((value) => value.length > 0)
    : [],
});

const normalizeGroups = (response: SocialConnectionStatusResponse): PlatformConnectionGroup[] => {
  const byPlatform = new Map<PlatformKey, PlatformConnectionGroup>();
  ALL_PLATFORM_IDS.forEach((platform) => byPlatform.set(platform, makeDefaultGroup(platform)));

  if (Array.isArray(response.platformGroups) && response.platformGroups.length > 0) {
    response.platformGroups.forEach((group) => {
      if (!ALL_PLATFORM_IDS.includes(group.platform)) return;
      const accounts = (group.accounts ?? []).map((entry) =>
        normalizeConnection(group.platform, entry)
      );
      const currentDefault = accounts.find((account) => account.isDefault && account.status === 'connected');
      byPlatform.set(group.platform, {
        platform: group.platform,
        accounts,
        defaultConnectionId: group.defaultConnectionId ?? currentDefault?.id ?? null,
      });
    });
  } else if (Array.isArray(response.connections)) {
    response.connections.forEach((entry) => {
      if (!ALL_PLATFORM_IDS.includes(entry.platform)) return;
      const normalized = normalizeConnection(entry.platform, entry);
      const group = byPlatform.get(entry.platform) ?? makeDefaultGroup(entry.platform);
      group.accounts.push(normalized);
      if (normalized.isDefault && normalized.status === 'connected') {
        group.defaultConnectionId = normalized.id;
      }
      byPlatform.set(entry.platform, group);
    });
  }

  return ALL_PLATFORM_IDS.map((platform) => byPlatform.get(platform) ?? makeDefaultGroup(platform));
};

export const useSocialConnections = (): UseSocialConnectionsResult => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [platformGroups, setPlatformGroups] = useState<PlatformConnectionGroup[]>(() =>
    ALL_PLATFORM_IDS.map((platform) => makeDefaultGroup(platform)),
  );

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setPlatformGroups(ALL_PLATFORM_IDS.map((platform) => makeDefaultGroup(platform)));
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: invokeError } =
        await supabase.functions.invoke<SocialConnectionStatusResponse>('social-connection-status', {
          body: {},
        });

      if (invokeError) {
        throw new Error(invokeError.message || 'Unable to load social connection status');
      }

      if (!data?.success) {
        throw new Error('Unable to load social connection status');
      }

      setPlatformGroups(normalizeGroups(data));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load social connection status';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connections = useMemo(
    () => platformGroups.flatMap((group) => group.accounts),
    [platformGroups],
  );

  const connectedPlatforms = useMemo(
    () =>
      platformGroups
        .filter((group) => group.accounts.some((connection) => connection.status === 'connected'))
        .map((group) => group.platform),
    [platformGroups],
  );

  const hasAnyConnected = connectedPlatforms.length > 0;

  const isConnected = useCallback(
    (platform: PlatformKey) =>
      platformGroups
        .find((group) => group.platform === platform)
        ?.accounts.some((connection) => connection.status === 'connected') === true,
    [platformGroups],
  );

  const getDefaultConnection = useCallback(
    (platform: PlatformKey) => {
      const group = platformGroups.find((entry) => entry.platform === platform);
      if (!group) return null;
      if (group.defaultConnectionId) {
        return group.accounts.find((account) =>
          account.id === group.defaultConnectionId && account.status === 'connected'
        ) ?? null;
      }
      const connectedAccounts = group.accounts.filter((account) => account.status === 'connected');
      return connectedAccounts.length === 1 ? connectedAccounts[0] : null;
    },
    [platformGroups],
  );

  const connect = useCallback(
    async (platform: PlatformKey, options?: { setAsDefault?: boolean }) => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          success: boolean;
          connected?: boolean;
          authUrl?: string;
          error?: string;
        }>('social-connect-init', {
          body: {
            platform,
            setAsDefault: options?.setAsDefault === true,
          },
        });

        if (invokeError) {
          throw new Error(invokeError.message || 'Unable to start account connection flow');
        }

        if (!data?.success) {
          return { success: false, error: data?.error ?? 'Unable to start account connection flow' };
        }

        if (data.authUrl) {
          return { success: true, redirectUrl: data.authUrl };
        }

        await refresh();
        return { success: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to start account connection flow';
        return { success: false, error: message };
      }
    },
    [refresh],
  );

  const disconnect = useCallback(
    async (connectionId: string) => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          success: boolean;
          error?: string;
        }>('social-disconnect', {
          body: { connectionId },
        });

        if (invokeError) {
          throw new Error(invokeError.message || 'Unable to delete account');
        }

        if (!data?.success) {
          return { success: false, error: data?.error ?? 'Unable to delete account' };
        }

        await refresh();
        return { success: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to delete account';
        return { success: false, error: message };
      }
    },
    [refresh],
  );

  const setDefault = useCallback(
    async (connectionId: string) => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          success: boolean;
          error?: string;
        }>('social-set-default', {
          body: { connectionId },
        });
        if (invokeError) {
          throw new Error(invokeError.message || 'Unable to set default account');
        }
        if (!data?.success) {
          return { success: false, error: data?.error ?? 'Unable to set default account' };
        }
        await refresh();
        return { success: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to set default account';
        return { success: false, error: message };
      }
    },
    [refresh],
  );

  const rename = useCallback(
    async (connectionId: string, accountName: string) => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          success: boolean;
          error?: string;
        }>('social-update-label', {
          body: { connectionId, accountName },
        });
        if (invokeError) {
          throw new Error(invokeError.message || 'Unable to update account label');
        }
        if (!data?.success) {
          return { success: false, error: data?.error ?? 'Unable to update account label' };
        }
        await refresh();
        return { success: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to update account label';
        return { success: false, error: message };
      }
    },
    [refresh],
  );

  const refreshBilling = useCallback(
    async (platform: PlatformKey, connectionId: string) => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke<{
          success: boolean;
          billingStatus?: PlatformBillingStatus;
          billingCheckedAt?: string | null;
          billingMessage?: string | null;
          billingEvidence?: Record<string, unknown> | null;
          error?: string;
        }>('platform-billing-readiness', {
          body: { platform, connectionId },
        });

        if (invokeError) {
          throw new Error(invokeError.message || 'Unable to verify account billing');
        }
        if (!data?.success) {
          return { success: false, error: data?.error ?? 'Unable to verify account billing' };
        }
        setPlatformGroups((previous) =>
          previous.map((group) => {
            if (group.platform !== platform) return group;
            return {
              ...group,
              accounts: group.accounts.map((account) =>
                account.id === connectionId
                  ? {
                      ...account,
                      billingStatus: data.billingStatus ?? account.billingStatus,
                      billingCheckedAt: data.billingCheckedAt ?? account.billingCheckedAt,
                      billingMessage: data.billingMessage ?? null,
                      billingEvidence: data.billingEvidence ?? null,
                    }
                  : account,
              ),
            };
          }),
        );
        return {
          success: true,
          billingStatus: data.billingStatus,
          billingCheckedAt: data.billingCheckedAt ?? null,
          billingMessage: data.billingMessage ?? null,
          billingEvidence: data.billingEvidence ?? null,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to verify account billing';
        return { success: false, error: message };
      }
    },
    [refresh],
  );

  return {
    loading,
    error,
    platformGroups,
    connections,
    connectedPlatforms,
    hasAnyConnected,
    isConnected,
    getDefaultConnection,
    refresh,
    connect,
    disconnect,
    setDefault,
    rename,
    refreshBilling,
  };
};
