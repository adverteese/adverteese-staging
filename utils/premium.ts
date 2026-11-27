// Plans (and admin access) that include the Premium features.
const PREMIUM_PLAN_TIERS = new Set(['premium', 'enterprise', 'admin']);

export function isPremiumPlanTier(tier: unknown): boolean {
  return typeof tier === 'string' && PREMIUM_PLAN_TIERS.has(tier.trim().toLowerCase());
}
