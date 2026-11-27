import { isEnterprisePlatformManagedPublishingEnabled } from "./feature-flags.ts";

export type AdsPublishingBillingMode = "connected_account" | "platform_wallet";

type ResolvePublishingBillingModeResult = {
  mode: AdsPublishingBillingMode;
  planTier: string | null;
  featureEnabled: boolean;
};

const ACTIVE_SUBSCRIPTION_STATUSES = ["active", "trialing"];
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
    Deno.env.get("ADS_PLATFORM_MANAGED_PUBLISHING_TIERS") ??
      Deno.env.get("NEXT_PUBLIC_ADS_PLATFORM_MANAGED_PUBLISHING_TIERS") ??
      undefined,
  );
  return configured.size > 0 ? configured : DEFAULT_PLATFORM_MANAGED_TIERS;
};

const isMissingRowsError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code ?? "") : "";
  return code === "PGRST116";
};

export const resolveActivePlanTier = async (
  supabaseAdmin: any,
  userId: string,
): Promise<string | null> => {
  try {
    const from = supabaseAdmin?.from;
    if (typeof from !== "function") return null;

    const subscriptionsTable = from.call(supabaseAdmin, "user_subscriptions");
    if (!subscriptionsTable || typeof subscriptionsTable.select !== "function") {
      return null;
    }

    const subscriptionQuery = subscriptionsTable.select("subscription_plans(tier)");
    if (!subscriptionQuery || typeof subscriptionQuery.eq !== "function") {
      return null;
    }

    const byUserQuery = subscriptionQuery.eq("user_id", userId);
    if (!byUserQuery || typeof byUserQuery.eq !== "function") {
      return null;
    }

    const statusScopedQuery = typeof byUserQuery.in === "function"
      ? byUserQuery.in("status", ACTIVE_SUBSCRIPTION_STATUSES)
      : byUserQuery.eq("status", "active");
    if (!statusScopedQuery) {
      return null;
    }

    const orderedQuery = typeof statusScopedQuery.order === "function"
      ? statusScopedQuery.order("created_at", { ascending: false })
      : statusScopedQuery;
    const limitedQuery = typeof orderedQuery.limit === "function"
      ? orderedQuery.limit(1)
      : orderedQuery;

    if (typeof limitedQuery.maybeSingle !== "function") {
      return null;
    }

    const { data, error } = await limitedQuery.maybeSingle();

    if (error) {
      if (isMissingRowsError(error)) {
        return null;
      }
      throw error;
    }

    const tier = data?.subscription_plans?.tier;
    if (typeof tier !== "string" || tier.trim().length === 0) return null;
    return tier.trim().toLowerCase();
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
};

export const resolvePublishingBillingMode = async (
  supabaseAdmin: any,
  userId: string,
): Promise<ResolvePublishingBillingModeResult> => {
  const featureEnabled = isEnterprisePlatformManagedPublishingEnabled();
  const planTier = await resolveActivePlanTier(supabaseAdmin, userId);
  const isEligibleTier = typeof planTier === "string" &&
    resolvePlatformManagedTierAllowlist().has(planTier);
  if (featureEnabled && isEligibleTier) {
    return {
      mode: "platform_wallet",
      planTier,
      featureEnabled,
    };
  }
  return {
    mode: "connected_account",
    planTier,
    featureEnabled,
  };
};
