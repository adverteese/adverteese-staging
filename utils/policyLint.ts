import logger from '@/lib/logger';

export type Platform =
  | 'google_ads'
  | 'facebook_ads'
  | 'instagram_ads'
  | 'tiktok_ads'
  | 'youtube_ads'
  | string;

export interface PolicyViolation {
  type: 'forbidden_claim' | 'personal_attribute' | 'special_category';
  message: string;
  platform?: Platform;
}

export interface PolicyLintResult {
  violations: PolicyViolation[];
}

const FORBIDDEN_CLAIMS: Record<string, RegExp[]> = {
  default: [/\bguaranteed\b/i, /\bcure\b/i, /100%\s*free/i],
  facebook_ads: [/\bmake money fast\b/i],
  google_ads: [/\bbest price\b/i],
  // YouTube ads follow Google's ad policies.
  youtube_ads: [/\bbest price\b/i],
};

const PERSONAL_ATTRIBUTES = [
  /\bage\b/i,
  /\bgender\b/i,
  /\brace\b/i,
  /\breligion\b/i,
  /\bethnicity\b/i,
  /\bsexual\s*orientation\b/i,
];

const SPECIAL_CATEGORIES: Record<string, RegExp> = {
  politics: /election|vote|candidate/i,
  credit: /loan|credit/i,
  employment: /hiring|job/i,
  housing: /rent|housing|apartment/i,
};

export function lintAdContent(content: string, platform?: Platform): PolicyLintResult {
  const violations: PolicyViolation[] = [];
  const claimRules = [
    ...(FORBIDDEN_CLAIMS.default || []),
    ...(FORBIDDEN_CLAIMS[platform || ''] || []),
  ];

  claimRules.forEach((rule) => {
    if (rule.test(content)) {
      violations.push({
        type: 'forbidden_claim',
        message: `Forbidden claim: "${rule.source}"`,
        platform,
      });
    }
  });

  PERSONAL_ATTRIBUTES.forEach((rule) => {
    if (rule.test(content)) {
      violations.push({
        type: 'personal_attribute',
        message: 'Avoid referencing personal attributes',
        platform,
      });
    }
  });

  Object.entries(SPECIAL_CATEGORIES).forEach(([category, rule]) => {
    if (rule.test(content)) {
      violations.push({
        type: 'special_category',
        message: `Potential special category: ${category}`,
        platform,
      });
    }
  });

  return { violations };
}

export async function logPolicyViolations(
  violations: PolicyViolation[],
  userId?: string,
  adId?: string,
) {
  if (!violations.length) return;
  const rows = violations.map((v) => ({
    user_id: userId,
    ad_id: adId,
    type: v.type,
    message: v.message,
    platform: v.platform,
    created_at: new Date().toISOString(),
  }));
  try {
    const { supabase } = await import('@/integrations/supabase/client');
    await supabase.from('policy_flags').insert(rows);
  } catch (e) {
    logger.warn('Failed to log policy violations', e);
  }
}
