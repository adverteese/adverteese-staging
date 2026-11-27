import { isPremiumPlanTier } from '@/utils/premium';
import type { InfoTipKey } from '@/utils/infoTips';

// What the Premium plans add on top of the paid plans. One place, so the
// pricing page always matches what the site really does.
export const PREMIUM_EXTRAS: { label: string; tip: InfoTipKey }[] = [
  { label: 'Anabel plans, writes and double-checks each ad', tip: 'planningSteps' },
  { label: 'Anabel learns from your past ads and uses what worked', tip: 'lessons' },
  { label: 'Ask Anabel questions about how your ads did', tip: 'askAnabel' },
  { label: 'See who the ad platforms say your ads reached', tip: 'audience' },
];

export type PlanFeatureGroup = 'free' | 'paid' | 'premium';

export function planFeatureGroup(tier: string | null | undefined): PlanFeatureGroup {
  const t = String(tier ?? '').trim().toLowerCase();
  if (t === 'free' || t === '') return 'free';
  return isPremiumPlanTier(t) ? 'premium' : 'paid';
}
