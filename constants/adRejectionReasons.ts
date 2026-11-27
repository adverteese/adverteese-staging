// Standard rejection reasons shown to admin when rejecting an ad, so the
// reason that reaches the client (via the notification + email built for
// admin-ads' update_status action) is specific rather than one generic
// sentence every time.
//
// This list is grounded in what this app can actually check (the claims/
// length categories mirror supabase/functions/_shared/ad-copy-checks.ts)
// plus standard ad-review categories for everything that still needs a
// human's judgment (visuals, brand fit, policy, broken/incorrect info).
// It is not a verified port of any other system's category list.

export interface RejectionReasonOption {
  id: string;
  label: string;
}

export const REJECTION_REASONS: RejectionReasonOption[] = [
  {
    id: 'claims',
    label:
      'Includes unverified or prohibited claims (guarantees, invented stats, medical claims, etc.)',
  },
  {
    id: 'length',
    label: "Text is too long for the platform(s) selected",
  },
  {
    id: 'visual_quality',
    label: 'Image or video is unclear, broken, or low quality',
  },
  {
    id: 'brand_mismatch',
    label: "Doesn't match the brand's guidelines or tone",
  },
  {
    id: 'policy',
    label: 'Inappropriate or platform-policy-violating content',
  },
  {
    id: 'incorrect_info',
    label: 'Incorrect or missing information (e.g. broken link, wrong price)',
  },
];

/**
 * Which of the standard reasons the automatic deterministic checks already
 * flagged for this ad (see ad-copy-checks.ts's claimIssues/lengthIssues),
 * so admin can see at a glance what the code already caught instead of
 * re-diagnosing it by eye. Defensive against an ad with no/legacy
 * compliance_flags shape.
 */
export const suggestedRejectionReasonIds = (
  complianceFlags: unknown,
): string[] => {
  if (!complianceFlags || typeof complianceFlags !== 'object') return [];
  const flags = complianceFlags as {
    claimIssues?: unknown;
    lengthIssues?: unknown;
  };
  const ids: string[] = [];
  if (Array.isArray(flags.claimIssues) && flags.claimIssues.length > 0) {
    ids.push('claims');
  }
  if (Array.isArray(flags.lengthIssues) && flags.lengthIssues.length > 0) {
    ids.push('length');
  }
  return ids;
};
