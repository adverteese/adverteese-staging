// @ts-nocheck
// How it works: Fetches subscription metadata for the authenticated user, applies role-based
// overrides, and normalizes the result into feature toggles for the UI. Expired plans are
// downgraded to the free tier while retaining the previous plan for observability.
// How to run: Import within React components; the hook internally queries Supabase and caches
// a sanitized fallback in localStorage.
// Assumptions: Supabase tables `user_subscriptions` and `ads` exist and are accessible with the
// current auth session. Browser environments offer localStorage for caching.
// Limits: Relies on external processes to update subscription statuses; it only reads data and
// surfaces errors via toast notifications.
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';

interface SubscriptionPlan {
  tier?: string;
  name?: string;
  description?: string;
  price?: number;
  currency?: string;
  max_platforms?: number;
  max_duration_days?: number;
  allowed_platforms?: string[];
  advanced_features_enabled?: boolean;
  ai_generation_enabled?: boolean;
  ai_generation_credits?: number;
  ad_limit?: number;
  id?: string;
}

interface SubscriptionStatus {
  isActive: boolean;
  isExpired: boolean;
  plan: SubscriptionPlan | null;
  maxPlatforms: number;
  allowedPlatforms: string[];
  hasAdvancedFeatures: boolean;
  hasAIGeneration: boolean;
  adLimit: number;
  adsCreated: number;
  expiresAt: string | null;
  expiredPlan: SubscriptionPlan | null;
  billingInterval: 'monthly' | 'yearly';
}

const ALL_ADVERTEESE_PLATFORMS = [
  'google_ads',
  'facebook_ads',
  'instagram_ads',
  'tiktok_ads',
  'youtube_ads',
];
const ACTIVE_SUBSCRIPTION_STATUSES = ['active', 'trialing'];

export const useSubscriptionStatus = () => {
  const { user, userProfile } = useAuth();
  const normalizeTier = useCallback((tier?: string | null) => {
    return typeof tier === 'string' ? tier.trim().toLowerCase() : '';
  }, []);

  const normalizePlanPlatformAccess = useCallback(
    (plan: SubscriptionPlan | null): SubscriptionPlan | null => {
      if (!plan) return plan;
      const normalizedTier = normalizeTier(plan.tier);
      const isFreeTier = normalizedTier === 'free';
      const normalizedMaxPlatforms = isFreeTier
        ? typeof plan.max_platforms === 'number' && Number.isFinite(plan.max_platforms)
          ? Math.max(0, Math.trunc(plan.max_platforms))
          : 0
        : -1;
      const normalizedMaxDurationDays = isFreeTier
        ? typeof plan.max_duration_days === 'number' && Number.isFinite(plan.max_duration_days)
          ? Math.max(0, Math.trunc(plan.max_duration_days))
          : 0
        : -1;
      const normalizedAdLimit = isFreeTier
        ? typeof plan.ad_limit === 'number' && Number.isFinite(plan.ad_limit)
          ? Math.max(0, Math.trunc(plan.ad_limit))
          : 0
        : -1;
      const normalizedAllowed = isFreeTier
        ? Array.isArray(plan.allowed_platforms)
          ? plan.allowed_platforms
          : []
        : ALL_ADVERTEESE_PLATFORMS;
      return {
        ...plan,
        max_platforms: normalizedMaxPlatforms,
        allowed_platforms: normalizedAllowed,
        max_duration_days: normalizedMaxDurationDays,
        ad_limit: normalizedAdLimit,
      };
    },
    [normalizeTier],
  );

  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus>({
    isActive: false,
    isExpired: false,
    plan: null,
    maxPlatforms: 0,
    allowedPlatforms: [],
    hasAdvancedFeatures: false,
    hasAIGeneration: false,
    adLimit: 0,
    adsCreated: 0,
    expiresAt: null,
    expiredPlan: null,
    billingInterval: 'monthly',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const STORAGE_KEY = 'subscription-status';

  const buildFreeTierStatus = useCallback(
    (overrides: Partial<SubscriptionStatus> = {}): SubscriptionStatus => ({
      isActive: false,
      isExpired: false,
      plan: {
        tier: 'free',
        name: 'Free Plan',
        max_platforms: 0,
        max_duration_days: 0,
        allowed_platforms: [],
        advanced_features_enabled: false,
        ai_generation_enabled: false,
        ad_limit: 0,
      },
      maxPlatforms: 0,
      allowedPlatforms: overrides.allowedPlatforms ?? [],
      hasAdvancedFeatures: false,
      hasAIGeneration: false,
      adLimit: 0,
      adsCreated: 0,
      expiresAt: null,
      expiredPlan: null,
      billingInterval: 'monthly',
      ...overrides,
    }),
    [],
  );

  // The most recent paid plan that ran out. Shown as "your previous plan" so the
  // client can see what they will get back by renewing. Its features stay off.
  const fetchLapsedPaidPlan = useCallback(async (): Promise<{
    plan: SubscriptionPlan;
    expiresAt: string | null;
    billingInterval: 'monthly' | 'yearly';
  } | null> => {
    try {
      const { data, error } = await supabase
        .from('user_subscriptions')
        .select('expires_at, billing_interval, subscription_plans (*)')
        .eq('user_id', user?.id || '')
        .eq('status', 'expired')
        .order('expires_at', { ascending: false })
        .limit(5);
      if (error || !Array.isArray(data)) return null;
      for (const row of data as any[]) {
        const plan = row?.subscription_plans as SubscriptionPlan | undefined;
        if (plan && normalizeTier(plan.tier) !== 'free') {
          return {
            plan: normalizePlanPlatformAccess(plan) as SubscriptionPlan,
            expiresAt: row.expires_at ?? null,
            billingInterval: row.billing_interval === 'yearly' ? 'yearly' : 'monthly',
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }, [user?.id]);

  const fetchFreePlan = useCallback(async (): Promise<SubscriptionPlan | null> => {
    try {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('tier', 'free')
        .eq('is_active', true)
        .order('price', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (error) {
        // PGRST116 indicates no rows returned; treat as missing plan without noise
        if (error.code !== 'PGRST116') {
          console.error('Error fetching free plan:', error);
        }
        return null;
      }

      return normalizePlanPlatformAccess((data as SubscriptionPlan) || null);
    } catch (err) {
      const message = err instanceof Error ? err.message : JSON.stringify(err);
      console.error('Unexpected error fetching free plan:', message);
      return null;
    }
  }, [normalizePlanPlatformAccess]);

  const fetchSubscriptionStatus = useCallback(async () => {
    try {
      setError(null);
      const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

      if (isAdmin) {
        // Admins get unlimited access
        setSubscriptionStatus({
          isActive: true,
          isExpired: false,
          plan: { tier: 'admin', name: 'Admin Access' },
          maxPlatforms: -1,
          allowedPlatforms: ALL_ADVERTEESE_PLATFORMS,
          hasAdvancedFeatures: true,
          hasAIGeneration: true,
          adLimit: -1,
          adsCreated: 0,
          expiresAt: null,
          expiredPlan: null,
          billingInterval: 'monthly',
        });
        setLoading(false);
        return;
      }

      // Fetch the latest paid subscription considered active for product access.
      let subscriptionQuery: any = supabase
        .from('user_subscriptions')
        .select(
          `
          *,
          subscription_plans (*)
        `,
        )
        .eq('user_id', user?.id || '');

      if (typeof subscriptionQuery?.in === 'function') {
        subscriptionQuery = subscriptionQuery.in('status', ACTIVE_SUBSCRIPTION_STATUSES);
      } else {
        subscriptionQuery = subscriptionQuery.eq('status', 'active');
      }

      if (typeof subscriptionQuery?.order === 'function') {
        subscriptionQuery = subscriptionQuery.order('created_at', { ascending: false });
      }
      if (typeof subscriptionQuery?.limit === 'function') {
        subscriptionQuery = subscriptionQuery.limit(1);
      }

      const { data: subscription, error: subscriptionError } = await subscriptionQuery.maybeSingle();

      const isNoRowsError =
        subscriptionError?.code === 'PGRST116' && subscriptionError.details?.includes('0 rows');

      if (subscriptionError && !isNoRowsError) {
        const message = subscriptionError.message || JSON.stringify(subscriptionError);
        console.error('Error fetching subscription:', message);
        setError(message);
        toast({
          title: 'Error',
          description: 'Failed to fetch subscription',
          variant: 'destructive',
        });
        if (typeof window !== 'undefined') {
          const cached = window.localStorage.getItem(STORAGE_KEY);
          if (cached) {
            try {
              setSubscriptionStatus(JSON.parse(cached));
            } catch {
              /* ignore JSON parse errors */
            }
          }
        }
        return;
      }

      if (!subscription || !subscription.subscription_plans) {
        // No active subscription found - fallback to free tier limits sourced from the default plan
        const freePlan = await fetchFreePlan();
        const lapsed = await fetchLapsedPaidPlan();
        const { count: adsCreated } = await supabase
          .from('ads')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user?.id || '');

        const status = buildFreeTierStatus({
          plan: freePlan ?? null,
          ...(lapsed
            ? {
                isExpired: true,
                expiresAt: lapsed.expiresAt,
                expiredPlan: lapsed.plan,
                billingInterval: lapsed.billingInterval,
              }
            : {}),
          adsCreated: adsCreated || 0,
          adLimit: freePlan?.ad_limit ?? 0,
          maxPlatforms: freePlan?.max_platforms ?? 0,
          allowedPlatforms: freePlan?.allowed_platforms ?? [],
          hasAdvancedFeatures: Boolean(freePlan?.advanced_features_enabled),
          hasAIGeneration: Boolean(freePlan?.ai_generation_enabled),
        });
        setSubscriptionStatus(status);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(status));
        }
        return;
      }

      const plan = normalizePlanPlatformAccess(
        subscription.subscription_plans as SubscriptionPlan,
      );
      const billingInterval =
        subscription.billing_interval === 'yearly' ? 'yearly' : 'monthly';
      const now = new Date();
      const expiresAt = subscription.expires_at ? new Date(subscription.expires_at) : null;
      const isExpired = expiresAt ? now >= expiresAt : false;
      const normalizedTier = normalizeTier(plan?.tier);
      const isFreeTier = normalizedTier === 'free';
      const adLimit = isFreeTier ? plan?.ad_limit ?? 0 : -1;

      const { count: adsCreated } = await supabase
        .from('ads')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user?.id || '')
        .gte('created_at', subscription.started_at);
      const lapsedBehindFree = !isExpired && isFreeTier ? await fetchLapsedPaidPlan() : null;
      const freePlan = isExpired ? await fetchFreePlan() : null;
      const status = lapsedBehindFree
        ? buildFreeTierStatus({
            plan: plan ?? null,
            isExpired: true,
            adsCreated: adsCreated || 0,
            expiresAt: lapsedBehindFree.expiresAt,
            expiredPlan: lapsedBehindFree.plan,
            adLimit: plan?.ad_limit ?? 0,
            maxPlatforms: plan?.max_platforms ?? 0,
            allowedPlatforms: plan?.allowed_platforms ?? [],
            hasAdvancedFeatures: Boolean(plan?.advanced_features_enabled),
            hasAIGeneration: Boolean(plan?.ai_generation_enabled),
            billingInterval: lapsedBehindFree.billingInterval,
          })
        : isExpired
        ? buildFreeTierStatus({
            plan: freePlan ?? null,
            isExpired: true,
            adsCreated: adsCreated || 0,
            expiresAt: subscription.expires_at ?? null,
            expiredPlan: plan,
            adLimit: freePlan?.ad_limit ?? 0,
            maxPlatforms: freePlan?.max_platforms ?? 0,
            allowedPlatforms: freePlan?.allowed_platforms ?? [],
            hasAdvancedFeatures: Boolean(freePlan?.advanced_features_enabled),
            hasAIGeneration: Boolean(freePlan?.ai_generation_enabled),
            billingInterval,
          })
        : {
            isActive: true,
            isExpired: false,
            plan,
            maxPlatforms: plan?.max_platforms ?? -1,
            allowedPlatforms: isFreeTier
              ? plan?.allowed_platforms ?? []
              : ALL_ADVERTEESE_PLATFORMS,
            hasAdvancedFeatures: plan?.advanced_features_enabled || false,
            hasAIGeneration: plan?.ai_generation_enabled || false,
            adLimit,
            adsCreated: adsCreated || 0,
            expiresAt: subscription.expires_at ?? null,
            expiredPlan: null,
            billingInterval,
          };
      setSubscriptionStatus(status);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(status));
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : JSON.stringify(error);
      console.error('Error in fetchSubscriptionStatus:', message);
      setError(message);
      toast({
        title: 'Error',
        description: 'Failed to fetch subscription',
        variant: 'destructive',
      });
      if (typeof window !== 'undefined') {
        const cached = window.localStorage.getItem(STORAGE_KEY);
        if (cached) {
          try {
            setSubscriptionStatus(JSON.parse(cached));
          } catch {
            /* ignore JSON parse errors */
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [
    user,
    userProfile,
    buildFreeTierStatus,
    normalizePlanPlatformAccess,
    fetchFreePlan,
    fetchLapsedPaidPlan,
    normalizeTier,
  ]);

  useEffect(() => {
    if (user) {
      fetchSubscriptionStatus();
    } else {
      setLoading(false);
    }
  }, [user, fetchSubscriptionStatus]);

  const canEditAds = () => {
    if (!user) {
      return false;
    }

    const role = userProfile?.role;
    // Default to allowing edits unless the profile explicitly marks the user as read-only
    if (!role) {
      return true;
    }

    return !['read_only', 'viewer'].includes(role);
  };

  const getReadOnlyReason = () => {
    if (!user) {
      return 'Sign in to manage your ads.';
    }

    const role = userProfile?.role;
    if (role && ['read_only', 'viewer'].includes(role)) {
      return 'Your current role is read-only. Contact support to update your permissions.';
    }

    return null;
  };

  const canCreateAd = () => {
    const { adLimit, adsCreated } = subscriptionStatus;
    return adLimit === -1 || adsCreated < adLimit;
  };

  return {
    subscriptionStatus,
    loading,
    error,
    canEditAds,
    getReadOnlyReason,
    canCreateAd,
    refetch: fetchSubscriptionStatus,
  };
};
