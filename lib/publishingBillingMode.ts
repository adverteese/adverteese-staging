import { isEnterprisePlatformManagedPublishingEnabled } from "@/lib/featureFlags";

export type AdsPublishingBillingMode = "connected_account" | "platform_wallet";

type ResolveBillingModeParams = {
  planTier?: string | null;
  isSubscriptionActive?: boolean;
};

const DEFAULT_PLATFORM_MANAGED_TIERS = new Set(["enterprise", "elite"]);

const parseTierAllowlist = (raw: string | undefined): Set<string> => {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.length > 0),
  );
};

const resolvePlatformManagedTierAllowlist = (): Set<string> => {
  const configured = parseTierAllowlist(
    process.env.NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS ??
      process.env.ADS_PLATFORM_MANAGED_PUBLISHING_TIERS,
  );
  return configured.size > 0 ? configured : DEFAULT_PLATFORM_MANAGED_TIERS;
};

export const resolveAdsPublishingBillingMode = (
  params: ResolveBillingModeParams,
): AdsPublishingBillingMode => {
  const tier = typeof params.planTier === "string"
    ? params.planTier.trim().toLowerCase()
    : "";
  const isEligibleTier = tier.length > 0 &&
    resolvePlatformManagedTierAllowlist().has(tier);
  const isEligibleActivePlan = params.isSubscriptionActive === true &&
    isEligibleTier;
  if (
    isEligibleActivePlan &&
    isEnterprisePlatformManagedPublishingEnabled()
  ) {
    return "platform_wallet";
  }
  return "connected_account";
};

export const isPlatformWalletBillingMode = (
  params: ResolveBillingModeParams,
): boolean => resolveAdsPublishingBillingMode(params) === "platform_wallet";
