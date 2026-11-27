import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdLimitData } from '../../supabase/functions/admin-ads/limit-check.ts';

function createMockSupabase({
  startedAt,
  adLimit,
  count,
  tier = 'pro',
}: {
  startedAt: string;
  adLimit: number;
  count: number;
  tier?: string;
}) {
  const adsQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    then: (resolve: (result: { count: number; error: null }) => void) =>
      resolve({ count, error: null }),
  };

  const subQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: {
        started_at: startedAt,
        subscription_plans: { ad_limit: adLimit, tier },
      },
      error: null,
    }),
  };

  subQuery.select.mockReturnValue(subQuery);
  subQuery.eq.mockReturnValue(subQuery);
  subQuery.order.mockReturnValue(subQuery);
  subQuery.limit.mockReturnValue(subQuery);

  const from = vi.fn((table: string) => {
    if (table === 'user_subscriptions') return subQuery;
    return adsQuery;
  });

  return { from, adsQuery };
}

describe('getAdLimitData', () => {
  it('allows approving when count is exactly at the limit after approval', async () => {
    const mock = createMockSupabase({
      startedAt: '2024-01-01',
      adLimit: 5,
      count: 4,
      tier: 'free',
    });

    const { adLimit, approvedCount } = await getAdLimitData(
      mock as unknown as SupabaseClient,
      'user1',
    );

    const allowed = !(adLimit > 0 && approvedCount >= adLimit);
    expect(allowed).toBe(true);
  });

  it('disallows approving when count already meets limit', async () => {
    const mock = createMockSupabase({
      startedAt: '2024-01-01',
      adLimit: 5,
      count: 5,
      tier: 'free',
    });

    const { adLimit, approvedCount } = await getAdLimitData(
      mock as unknown as SupabaseClient,
      'user1',
    );

    const allowed = !(adLimit > 0 && approvedCount >= adLimit);
    expect(allowed).toBe(false);
  });

  it('filters ads using subscription start date', async () => {
    const mock = createMockSupabase({
      startedAt: '2024-01-01',
      adLimit: 3,
      count: 2,
      tier: 'free',
    });

    const { adLimit, approvedCount } = await getAdLimitData(
      mock as unknown as SupabaseClient,
      'user1',
    );

    const allowed = !(adLimit > 0 && approvedCount >= adLimit);
    expect(allowed).toBe(true);
    expect(mock.adsQuery.gte).toHaveBeenCalledWith('created_at', '2024-01-01');
  });

  it('returns unlimited ad capacity for paid plans', async () => {
    const mock = createMockSupabase({
      startedAt: '2024-01-01',
      adLimit: 5,
      count: 10,
      tier: 'pro',
    });

    const { adLimit } = await getAdLimitData(mock as unknown as SupabaseClient, 'user1');
    expect(adLimit).toBe(-1);
  });
});
