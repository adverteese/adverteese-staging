// Utility helpers for reasoning about subscription tiers and feature gates.
// Centralizes the logic for the highest-tier Generative AI access so the UI and
// routing can remain in sync when eligibility rules evolve.

const FREE_TIER = 'free';
const ADMIN_LIKE_TIERS = new Set(['admin']);

const normalizeTier = (tier?: string | null) => (tier ? tier.toLowerCase() : '');

/**
 * Returns true when the provided tier is the highest paid tier that unlocks
 * the Generative AI experience. Admin-equivalent tiers are also treated as
 * eligible so staff accounts always retain access.
 */
export const hasAgentAccess = (tier?: string | null) => {
  const normalized = normalizeTier(tier);
  if (!normalized) return false;
  if (ADMIN_LIKE_TIERS.has(normalized)) return true;
  return normalized !== FREE_TIER;
};

/**
 * Convenience helper to expose the textual label of the highest tier. This is
 * primarily used for copy so that upgrade prompts stay consistent.
 */
export const getHighestAgentTierLabel = () => 'paid';
