import { afterEach, describe, expect, it } from 'vitest';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';

describe('resolveAdsPublishingBillingMode', () => {
  const originalFlag = process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE;
  const originalTierAllowlist = process.env.NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS;

  afterEach(() => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = originalFlag;
    process.env.NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS = originalTierAllowlist;
  });

  it('returns platform_wallet only for active enterprise users when the flag is enabled', () => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = 'true';
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'enterprise',
        isSubscriptionActive: true,
      }),
    ).toBe('platform_wallet');
  });

  it('falls back to connected_account when the flag is disabled', () => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = 'false';
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'enterprise',
        isSubscriptionActive: true,
      }),
    ).toBe('connected_account');
  });

  it('falls back to connected_account for non-enterprise tiers by default', () => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = 'true';
    delete process.env.NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS;
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'premium',
        isSubscriptionActive: true,
      }),
    ).toBe('connected_account');
  });

  it('supports configurable top-tier allowlist for platform-managed publishing', () => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = 'true';
    process.env.NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS = 'enterprise,premium,pro';
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'premium',
        isSubscriptionActive: true,
      }),
    ).toBe('platform_wallet');
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'pro',
        isSubscriptionActive: true,
      }),
    ).toBe('platform_wallet');
  });

  it('falls back to connected_account when enterprise plan is inactive', () => {
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE = 'true';
    expect(
      resolveAdsPublishingBillingMode({
        planTier: 'enterprise',
        isSubscriptionActive: false,
      }),
    ).toBe('connected_account');
  });
});
