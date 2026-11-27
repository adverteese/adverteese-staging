import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';

const mocks = vi.hoisted(() => ({
  subscriptionData: null as unknown as Record<string, unknown> | null,
  subscriptionError: null as unknown as {
    code: string;
    message: string;
    details?: string;
    hint?: string | null;
  } | null,
  adsCount: 0,
  freePlanData: null as unknown as Record<string, unknown> | null,
  freePlanError: null as
    | {
        code: string;
        message: string;
        details?: string;
        hint?: string | null;
      }
    | null,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'user_subscriptions') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: mocks.subscriptionData,
                    error: mocks.subscriptionError,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === 'ads') {
        return {
          select: () => ({
            eq: () => ({
              gte: () => Promise.resolve({ count: mocks.adsCount }),
              }),
          }),
        };
      }
      if (table === 'subscription_plans') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: () =>
                      Promise.resolve({
                        data: mocks.freePlanData,
                        error: mocks.freePlanError,
                      }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {} as unknown as Record<string, never>;
    },
  },
}));

const authMocks = vi.hoisted(() => ({
  user: { id: 'user1' } as { id: string } | null,
  userProfile: { role: 'user' } as { role: string } | null,
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => authMocks,
}));

beforeEach(() => {
  authMocks.user = { id: 'user1' };
  authMocks.userProfile = { role: 'user' };
  mocks.subscriptionError = null;
  mocks.freePlanError = null;
  mocks.freePlanData = {
    id: 'free-plan-id',
    tier: 'free',
    name: 'Free Plan',
    ad_limit: 2,
    max_platforms: 0,
    max_duration_days: 0,
    allowed_platforms: [],
    advanced_features_enabled: false,
    ai_generation_enabled: false,
    is_active: true,
  } as unknown as Record<string, unknown>;
  if (typeof window !== 'undefined') {
    window.localStorage.clear();
  }
});

describe('useSubscriptionStatus', () => {
  it('reads free plan limits from database', async () => {
    mocks.subscriptionData = {
      subscription_plans: {
        tier: 'free',
        max_platforms: 2,
        max_duration_days: 14,
        allowed_platforms: ['google_ads', 'facebook_ads'],
        advanced_features_enabled: false,
        ai_generation_enabled: false,
        ad_limit: 3,
      },
      expires_at: null,
      started_at: '2024-01-01T00:00:00Z',
    };
    mocks.adsCount = 1;

    const { result } = renderHook(() => useSubscriptionStatus());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.subscriptionStatus.plan?.tier).toBe('free');
    expect(result.current.subscriptionStatus.maxPlatforms).toBe(0);
    expect(result.current.subscriptionStatus.allowedPlatforms).toEqual([]);
    expect(result.current.subscriptionStatus.adLimit).toBe(3);
    expect(result.current.subscriptionStatus.adsCreated).toBe(1);
    expect(result.current.subscriptionStatus.expiredPlan).toBeNull();
  });

  it('sets loading to false when there is no authenticated user', async () => {
    authMocks.user = null;
    authMocks.userProfile = null;
    mocks.subscriptionData = null;
    mocks.adsCount = 0;

    const { result } = renderHook(() => useSubscriptionStatus());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.subscriptionStatus.isActive).toBe(false);
  });

  it('falls back to free tier when subscription is missing', async () => {
    mocks.subscriptionData = null;
    mocks.subscriptionError = {
      code: 'PGRST116',
      message: 'JSON object requested, multiple (or no) rows returned',
      details: 'The result contains 0 rows',
      hint: null,
    };
    mocks.adsCount = 0;

    const { result } = renderHook(() => useSubscriptionStatus());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.subscriptionStatus.plan?.tier).toBe('free');
    expect(result.current.subscriptionStatus.plan?.name).toBe('Free Plan');
    expect(result.current.subscriptionStatus.maxPlatforms).toBe(0);
    expect(result.current.subscriptionStatus.adLimit).toBe(2);
    expect(result.current.subscriptionStatus.expiredPlan).toBeNull();
  });

  it('downgrades expired plans to the free tier while retaining the previous plan metadata', async () => {
    mocks.subscriptionData = {
      subscription_plans: {
        tier: 'pro',
        name: 'Pro Plan',
        max_platforms: 5,
        max_duration_days: 60,
        allowed_platforms: ['google_ads', 'facebook_ads'],
        advanced_features_enabled: true,
        ai_generation_enabled: true,
        ad_limit: 10,
      },
      expires_at: '2024-01-01T00:00:00Z',
      started_at: '2023-01-01T00:00:00Z',
    } as unknown as Record<string, unknown>;
    mocks.adsCount = 4;

    const { result } = renderHook(() => useSubscriptionStatus());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.subscriptionStatus.isExpired).toBe(true);
    expect(result.current.subscriptionStatus.isActive).toBe(false);
    expect(result.current.subscriptionStatus.plan?.tier).toBe('free');
    expect(result.current.subscriptionStatus.maxPlatforms).toBe(0);
    expect(result.current.subscriptionStatus.hasAIGeneration).toBe(false);
    expect(result.current.subscriptionStatus.hasAdvancedFeatures).toBe(false);
    expect(result.current.subscriptionStatus.expiredPlan?.name).toBe('Pro Plan');
    expect(result.current.subscriptionStatus.adsCreated).toBe(4);
    expect(result.current.subscriptionStatus.adLimit).toBe(2);
  });
});
